'use strict';

// يصوّر «دليل اللعبة الكامل» من شاشة المزيد (مفتوح ومقفول).
// بيئة تطوير بس: node tools/shot-guide.js

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots');
const PORT = 5760 + Math.floor(Math.random() * 120);
const CDP_PORT = 9720 + Math.floor(Math.random() * 100);
const BASE = 'http://127.0.0.1:' + PORT;
const DB = '/tmp/swords-guide.db';
const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-guide-'));
const ADMIN = 'tok-guide';
const stamp = Math.random().toString(36).slice(2, 6).toUpperCase();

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
      body: JSON.stringify({ name: 'دليل ' + stamp }),
    })).json();
    const token = reg.token;

    chrome = spawn('/usr/bin/google-chrome', [
      '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', '--disable-dev-shm-usage',
      '--force-device-scale-factor=2', '--remote-debugging-port=' + CDP_PORT, '--user-data-dir=' + PROFILE,
      '--window-size=390,844', 'about:blank',
    ], { stdio: 'ignore' });
    const wsUrl = await waitForCdp();
    const cdp = await connect(wsUrl);
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844 });
    await cdp.send('Page.navigate', { url: BASE + '/?t=' + token });
    await sleep(2600);
    await evalJs(cdp, "(() => { const c=document.querySelector('#claim-gift'); if(c) c.click(); return 1; })()");
    await sleep(1800);
    await evalJs(cdp, "(() => { const t=document.querySelector('#tour-ok'); if(t) t.click(); return 1; })()");
    await sleep(700);
    await evalJs(cdp, "(() => { const m=document.querySelector('#modal'); if(m){ m.classList.add('hidden'); m.classList.remove('show'); m.innerHTML=''; } return 1; })()");
    await sleep(400);

    await evalJs(cdp, "(() => { const t=document.querySelector('.tab[data-screen=\"more\"]'); if(t) t.click(); return 1; })()");
    await sleep(1200);
    await shot(cdp, 'gd-01-more');
    console.log('  زر الدليل: ' + await evalJs(cdp, "(() => { const b=document.querySelector('#guide-full'); return b ? b.textContent.trim() : 'MISSING'; })()"));

    await evalJs(cdp, "(() => { const b=document.querySelector('#guide-full'); if(b) b.click(); return 1; })()");
    await sleep(800);
    await shot(cdp, 'gd-02-guide-closed');
    console.log('  أقسام: ' + await evalJs(cdp, "document.querySelectorAll('.guide-sec').length"));

    await evalJs(cdp, "(() => { document.querySelectorAll('.guide-sec')[0].open = true; document.querySelectorAll('.guide-sec')[5].open = true; return 1; })()");
    await sleep(600);
    await shot(cdp, 'gd-03-guide-open');
    console.log('  نص مفتوح: ' + (await evalJs(cdp, "(() => { const d=document.querySelectorAll('.guide-sec')[0]; return d ? d.innerText.replace(/\\s+/g,' ').slice(0,200) : 'MISSING'; })()")));
  } finally {
    if (chrome) chrome.kill();
    server.kill();
  }
}

async function evalJs(cdp, expression) {
  const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true });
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
          if (pending.has(myId)) { pending.delete(myId); reject(new Error('timeout ' + method)); }
        }, 25000);
      });
    },
  }));
}

main().catch((err) => { console.error('فشل: ' + err.message); process.exit(1); });
