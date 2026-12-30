'use strict';

// يصوّر الشاشات الفاضية لحساب جديد لسه ماخدش الهدية.
// بيئة تطوير بس: node tools/shot-empty.js

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots');
const PORT = 5860 + Math.floor(Math.random() * 120);
const CDP_PORT = 9820 + Math.floor(Math.random() * 90);
const BASE = 'http://127.0.0.1:' + PORT;
const DB = '/tmp/swords-empty.db';
const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-empty-'));
const ADMIN = 'tok-empty';
const stamp = Math.random().toString(36).slice(2, 6).toUpperCase();
const W = Number(process.env.SHEETS_W || 375);
const H = Number(process.env.SHEETS_H || 667);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
  server.stderr.on('data', (d) => process.stderr.write('[srv] ' + d));

  let chrome;
  try {
    for (let i = 0; i < 60; i += 1) {
      try { if ((await fetch(BASE + '/api/health')).ok) break; } catch (err) { /* لسه */ }
      await sleep(300);
    }
    const reg = await (await fetch(BASE + '/api/register', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'فاضي ' + stamp }),
    })).json();
    const token = reg.token;
    await fetch(BASE + '/api/admin/grant', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-admin-token': ADMIN },
      body: JSON.stringify({ accountId: reg.accountId, dollars: 3000, resources: { silver: 9000 }, note: 'تصوير شيتس' }),
    });

    chrome = spawn('/usr/bin/google-chrome', [
      '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', '--disable-dev-shm-usage',
      '--force-device-scale-factor=2', '--remote-debugging-port=' + CDP_PORT, '--user-data-dir=' + PROFILE,
      '--window-size=' + W + ',' + H, 'about:blank',
    ], { stdio: 'ignore' });
    const wsUrl = await waitForCdp();
    const cdp = await connect(wsUrl);
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true, screenWidth: W, screenHeight: H });
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: "try { localStorage.setItem('swords_spot_v1','1'); localStorage.setItem('swords_tour_v1','1'); } catch (e) {}",
    });
    await cdp.send('Page.navigate', { url: BASE + '/?t=' + token });
    await sleep(2600);
    await sleep(600);
    await js(cdp, "(() => { localStorage.setItem('swords_spot_v1','1'); const m=document.querySelector('#modal'); if(m){ m.classList.add('hidden'); m.classList.remove('show'); m.innerHTML=''; } const t=document.querySelector('.spot-tip'); if(t) t.remove(); return 1; })()");
    await sleep(300);

    const cases = [
      ['city-fresh', "(() => { const b=document.querySelector('.tab[data-screen=\"city\"]'); if(b) b.click(); return true; })()"],
      ['army-fresh', "(() => { const b=document.querySelector('.tab[data-screen=\"army\"]'); if(b) b.click(); return true; })()"],
      ['alliance-fresh', "(() => { const b=document.querySelector('.tab[data-screen=\"alliance\"]'); if(b) b.click(); return true; })()"],
      ['reports-fresh', "(() => { const b=document.querySelector('.tab[data-screen=\"reports\"]'); if(b) b.click(); return true; })()"],
      ['battle-fresh', "(() => { const b=document.querySelector('.tab[data-screen=\"battle\"]'); if(b) b.click(); return true; })()"],
      ['map-fresh', "(() => { const b=document.querySelector('.tab[data-screen=\"map\"]'); if(b) b.click(); return true; })()"],
      ['big-wallet', "(() => { const w=document.querySelector('#wallet-amount'); if(w) w.textContent='128,450'; return true; })()"],
    ];

    for (const [name, opener] of cases) {
      await js(cdp, "(() => { const m=document.querySelector('#modal'); if(m){ m.classList.add('hidden'); m.classList.remove('show'); m.innerHTML=''; } return 1; })()");
      await sleep(300);
      const opened = await js(cdp, opener);
      await sleep(900);
      const geo = await js(cdp, `(() => {
        const el = document.querySelector('#screen');
        if (!el) return { open: false };
        const txt = el.innerText.replace(/\\s+/g, ' ').trim();
        const box = el.getBoundingClientRect();
        const h1 = document.querySelector('.brand-text h1');
        return {
          open: true,
          viewport: window.innerWidth + 'x' + window.innerHeight,
          textLen: txt.length,
          head: txt.slice(0, 60),
          titleClipped: h1 ? h1.scrollWidth > h1.clientWidth + 1 : null,
          titleWidth: h1 ? Math.round(h1.getBoundingClientRect().width) : null,
          titleNeeds: h1 ? h1.scrollWidth : null,
        };
      })()`);
      console.log('  ' + name + ': ' + JSON.stringify(geo) + ' (opened=' + opened + ')');
      await shot(cdp, 'em-' + name);
    }
  } finally {
    if (chrome) chrome.kill();
    server.kill();
  }
}

async function js(cdp, expression) {
  const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  return r.result.value;
}

async function shot(cdp, name) {
  const r = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.data, 'base64'));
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
          if (pending.has(myId)) { pending.delete(myId); reject(new Error('timeout ' + method)); }
        }, 25000);
      });
    },
  }));
}

main().catch((err) => { console.error('فشل: ' + err.message); process.exit(1); });
