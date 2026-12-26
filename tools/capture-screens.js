'use strict';

// يشغّل السيرفر، يلعب أول خطوات، ويصوّر الشاشات على مقاس موبايل.
// بيئة تطوير بس: node tools/capture-screens.js

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'screenshots');
const PORT = 4173;
const CDP_PORT = 9400 + Math.floor(Math.random() * 200);
const BASE = 'http://127.0.0.1:' + PORT;
const DB = '/tmp/swords-capture.db';
const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-shot-'));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (url, opts = {}) => fetch(url, { ...opts, signal: AbortSignal.timeout(4000) });

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  for (const suffix of ['', '-wal', '-shm']) {
    try { fs.unlinkSync(DB + suffix); } catch (err) { /* مش موجود */ }
  }

  const server = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), GAME_DB: DB, ADMIN_TOKEN: 'capture-admin' },
    stdio: 'ignore',
  });

  await waitFor(BASE + '/api/health');
  console.log('server up');

  const reg = await api('/api/register', 'POST', { name: 'إمارة النخيل' });
  const token = reg.token;
  console.log('account', reg.accountId);

  const chrome = spawn('/usr/bin/google-chrome', [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    '--disable-dev-shm-usage',
    '--force-device-scale-factor=2',
    '--remote-debugging-port=' + CDP_PORT,
    '--user-data-dir=' + PROFILE,
    '--window-size=390,844',
    'about:blank',
  ], { stdio: 'ignore' });

  const wsUrl = await waitForCdp();
  const cdp = await connect(wsUrl);
  await cdp.send('Page.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 390, height: 844, deviceScaleFactor: 2, mobile: true,
    screenWidth: 390, screenHeight: 844,
  });

  await cdp.send('Page.navigate', { url: BASE + '/?t=' + token });
  await sleep(2600);

  // هدية البداية أول ما اللاعب يدخل
  await shot(cdp, '00-gift');
  await click(cdp, '#claim-gift');
  await sleep(1600);

  // لعب أول خطوات عن طريق الـ API
  const jobId = async () => (await api('/api/state', 'GET', null, token)).state.jobs[0].id;
  await api('/api/build', 'POST', { key: 'castle' }, token);
  await api('/api/speedup', 'POST', { jobId: await jobId() }, token);
  await api('/api/train', 'POST', { key: 'infantry', count: 12 }, token);
  await api('/api/speedup', 'POST', { jobId: await jobId() }, token);
  await api('/api/train', 'POST', { key: 'archer', count: 6 }, token);
  await api('/api/speedup', 'POST', { jobId: await jobId() }, token);
  await api('/api/build', 'POST', { key: 'mine' }, token);
  await api('/api/battle', 'POST', { targetId: 'camp-1' }, token);
  await sleep(3500);

  await shot(cdp, '01-city');
  await click(cdp, '[data-screen="army"]');
  await sleep(700);
  await shot(cdp, '02-barracks');
  await click(cdp, '[data-screen="battle"]');
  await sleep(700);
  await shot(cdp, '03-battles');
  await click(cdp, '[data-attack]');
  await sleep(1700);
  await shot(cdp, '04-battle-result');
  await click(cdp, '#close-modal');
  await sleep(400);
  await click(cdp, '[data-screen="reports"]');
  await sleep(700);
  await shot(cdp, '05-reports');
  await click(cdp, '#wallet-btn');
  await sleep(700);
  await shot(cdp, '06-topup');

  cdp.close();
  chrome.kill('SIGKILL');
  server.kill('SIGKILL');
  console.log('screenshots saved to', OUT);
  process.exit(0);
}

async function api(pathname, method = 'GET', body, token, extraHeaders = {}) {
  const res = await get(BASE + pathname, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: 'Bearer ' + token } : {}),
      ...extraHeaders,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(pathname + ': ' + JSON.stringify(data));
  return data;
}

async function waitFor(url) {
  for (let i = 0; i < 100; i++) {
    try {
      const res = await get(url);
      if (res.ok) return;
    } catch (err) { /* لسه */ }
    await sleep(150);
  }
  throw new Error('السيرفر مقامش: ' + url);
}

async function waitForCdp() {
  for (let i = 0; i < 100; i++) {
    try {
      const version = await (await get('http://127.0.0.1:' + CDP_PORT + '/json/version')).json();
      if (version.webSocketDebuggerUrl) {
        const page = await (await get('http://127.0.0.1:' + CDP_PORT + '/json/new?about:blank', { method: 'PUT' })).json();
        if (page.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
      }
    } catch (err) { /* لسه */ }
    await sleep(200);
  }
  throw new Error('المتصفح مقامش');
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let id = 0;
    const pending = new Map();
    const timer = setTimeout(() => reject(new Error('مهلة الاتصال بالمتصفح')), 10000);
    ws.addEventListener('open', () => {
      clearTimeout(timer);
      resolve({
        send(method, params = {}) {
          const msgId = ++id;
          return new Promise((res, rej) => {
            const t = setTimeout(() => rej(new Error('timeout: ' + method)), 15000);
            pending.set(msgId, { res: (v) => { clearTimeout(t); res(v); }, rej });
            ws.send(JSON.stringify({ id: msgId, method, params }));
          });
        },
        close() { try { ws.close(); } catch (err) { /* خلاص */ } },
      });
    });
    ws.addEventListener('error', (err) => { clearTimeout(timer); reject(err); });
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(JSON.stringify(msg.error)));
        else res(msg.result);
      }
    });
  });
}

async function click(cdp, selector) {
  const result = await cdp.send('Runtime.evaluate', {
    expression: `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return 'missing'; el.click(); return 'ok'; })()`,
    returnByValue: true,
  });
  if (result.result.value !== 'ok') throw new Error('مش لاقي العنصر: ' + selector);
}

async function shot(cdp, name) {
  const result = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const file = path.join(OUT, name + '.png');
  fs.writeFileSync(file, Buffer.from(result.data, 'base64'));
  console.log('  shot', file);
}

main().catch((err) => {
  console.error('فشل التصوير:', err.message);
  process.exit(1);
});
