'use strict';

// يتأكد إن شات التحالف بيوري وقت كل رسالة.
// بيئة تطوير بس: node tools/shot-chat.js

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots');
const PORT = 6060 + Math.floor(Math.random() * 150);
const CDP_PORT = 9860 + Math.floor(Math.random() * 100);
const BASE = 'http://127.0.0.1:' + PORT;
const DB = '/tmp/swords-chat.db';
const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-chat-'));
const ADMIN = 'tok-chat';
const stamp = Math.random().toString(36).slice(2, 6).toUpperCase();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(route, method, body, token) {
  const res = await fetch(BASE + route, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({ ok: false, error: 'رد مش مفهوم' }));
  if (!data.ok) throw new Error(route + ': ' + (data.error || res.status));
  return data;
}

async function admin(route, body) {
  const res = await fetch(BASE + route, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-admin-token': ADMIN },
    body: JSON.stringify(body),
  });
  return res.json();
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  for (const suffix of ['', '-wal', '-shm']) {
    try { fs.unlinkSync(DB + suffix); } catch (err) { /* مش موجود */ }
  }

  const server = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), GAME_DB: DB, ADMIN_TOKEN: ADMIN },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', () => {});
  server.stderr.on('data', (d) => process.stderr.write('[srv] ' + d));

  let chrome;
  try {
    for (let i = 0; i < 60; i += 1) {
      try {
        const r = await fetch(BASE + '/api/health');
        if (r.ok) break;
      } catch (err) { /* لسه بيقوم */ }
      await sleep(300);
    }

    const A = await api('/api/register', 'POST', { name: 'شات ' + stamp });
    await admin('/api/admin/grant', { accountId: A.accountId, dollars: 2000, note: 'تصوير شات' });
    const B = await api('/api/register', 'POST', { name: 'زميل ' + stamp });
    await admin('/api/admin/grant', { accountId: B.accountId, dollars: 2000, note: 'تصوير شات' });

    await api('/api/alliance/create', 'POST', { name: 'فرسان ' + stamp, tag: 'C' + stamp.slice(0, 3) }, A.token);
    const ally = await api('/api/state', 'GET', null, A.token);
    const tag = ally.state.world.alliance.tag;
    await api('/api/alliance/join', 'POST', { tag }, B.token);
    await api('/api/alliance/chat', 'POST', { text: 'مين بيغطي حرب الليل؟' }, B.token);
    await api('/api/alliance/chat', 'POST', { text: 'أنا جاهز من بعد العشاء' }, A.token);
    console.log('  التحالف جاهز: ' + tag);

    chrome = spawn('/usr/bin/google-chrome', [
      '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', '--disable-dev-shm-usage',
      '--force-device-scale-factor=2', '--remote-debugging-port=' + CDP_PORT, '--user-data-dir=' + PROFILE,
      '--window-size=390,844', 'about:blank',
    ], { stdio: 'ignore' });
    const wsUrl = await waitForCdp();
    const cdp = await connect(wsUrl);
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844 });
    await cdp.send('Page.navigate', { url: BASE + '/?t=' + A.token });
    await sleep(2600);
    await click(cdp, '#claim-gift').catch(() => {});
    await sleep(1800);
    await click(cdp, '#tour-ok').catch(() => {});
    await sleep(700);
    await closeModal(cdp);

    await cdp.send('Runtime.evaluate', {
      expression: `(() => { const t=document.querySelector('.tab[data-screen="alliance"]'); if(t) t.click(); return 1; })()`,
      returnByValue: true,
    });
    await sleep(1500);
    await shot(cdp, 'ct-01-chat');
    console.log('  شات: ' + (await text(cdp, '#screen')).slice(0, 400));
    const names = await cdp.send('Runtime.evaluate', {
      expression: "Array.from(document.querySelectorAll('.chat-name')).map(e => e.textContent.trim())",
      returnByValue: true,
    });
    console.log('  أسماء الرسائل: ' + JSON.stringify(names.result.value));

    fs.writeFileSync('/tmp/chat-shot.json', JSON.stringify({ accountId: A.accountId }));
  } finally {
    if (chrome) chrome.kill();
    server.kill();
  }
}

async function text(cdp, sel) {
  const r = await cdp.send('Runtime.evaluate', {
    expression: `(() => { const el = document.querySelector(${JSON.stringify(sel)}); return el ? el.innerText.replace(/\\s+/g,' ').trim() : 'MISSING'; })()`,
    returnByValue: true,
  });
  return r.result.value;
}

async function closeModal(cdp) {
  await cdp.send('Runtime.evaluate', {
    expression: "(() => { const m = document.querySelector('#modal'); if (!m || m.classList.contains('hidden')) return 'none'; m.classList.add('hidden'); m.classList.remove('show'); m.innerHTML = ''; return 'closed'; })()",
    returnByValue: true,
  });
  await sleep(400);
}

async function click(cdp, sel) {
  const r = await cdp.send('Runtime.evaluate', {
    expression: `(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return 'MISSING'; el.click(); return 'ok'; })()`,
    returnByValue: true,
  });
  if (r.result.value === 'MISSING') throw new Error('مش لاقي ' + sel);
  return r.result.value;
}

async function shot(cdp, name) {
  const r = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.data, 'base64'));
  console.log('  📸 ' + name + '.png');
}

async function waitForCdp() {
  for (let i = 0; i < 80; i += 1) {
    try {
      const version = await (await fetch('http://127.0.0.1:' + CDP_PORT + '/json/version')).json();
      if (version.webSocketDebuggerUrl) {
        const page = await (await fetch('http://127.0.0.1:' + CDP_PORT + '/json/new?about:blank', { method: 'PUT' })).json();
        if (page.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
      }
    } catch (err) { /* لسه */ }
    await sleep(200);
  }
  throw new Error('CDP مش راضي يقوم');
}

function connect(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
  });
  const ready = new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve);
    ws.addEventListener('error', reject);
  });
  return ready.then(() => ({
    send(method, params = {}) {
      id += 1;
      const myId = id;
      return new Promise((resolve, reject) => {
        pending.set(myId, { resolve, reject });
        ws.send(JSON.stringify({ id: myId, method, params }));
        setTimeout(() => {
          if (pending.has(myId)) {
            pending.delete(myId);
            reject(new Error('timeout ' + method));
          }
        }, 25000);
      });
    },
  }));
}

main().catch((err) => {
  console.error('فشل: ' + err.message);
  process.exit(1);
});
