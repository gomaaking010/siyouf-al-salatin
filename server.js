'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const dbModule = require('./db');
const game = require('./game');
const world = require('./world');

const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '0.0.0.0';
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || 'dev-admin-token';
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
};

const db = dbModule.open();
game.setFieldRateProvider(world.fieldRates);

// حالة كاملة: اللعبة + العالم، وبتحل المسيرات اللي وصلت الأول
function stateFor(accountId) {
  world.resolveMarches(db);
  return { ...game.getState(db, accountId), world: world.worldState(db, accountId) };
}

function sendJson(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(data);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) {
        reject(new Error('body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(new Error('bad json'));
      }
    });
    req.on('error', reject);
  });
}

function tokenFrom(req, url) {
  const header = req.headers['authorization'] || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  return url.searchParams.get('token') || '';
}

function requireAccount(req, url) {
  const account = game.accountByToken(db, tokenFrom(req, url));
  if (!account) throw new game.GameError('مش مسجّل دخول. اعمل حساب جديد.');
  return account;
}

const zlib = require('zlib');
const gzipCache = new Map(); // مسار + وقت تعديل => النسخة المضغوطة

function gzipFor(filePath, stat) {
  const key = filePath + ':' + stat.mtimeMs;
  const hit = gzipCache.get(key);
  if (hit) return hit;
  const raw = fs.readFileSync(filePath);
  const zipped = zlib.gzipSync(raw, { level: 9 });
  if (gzipCache.size > 200) gzipCache.clear();
  gzipCache.set(key, zipped);
  return zipped;
}

function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const filePath = path.join(PUBLIC_DIR, rel);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403).end('forbidden');
    return;
  }
  fs.stat(filePath, (statErr, stat) => {
    if (statErr || !stat.isFile()) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('not found');
      return;
    }
    // ETag بسيط من وقت التعديل والحجم: المتصفح بيسأل، والسيرفر بيرد 304 من غير ما يبعت الملف تاني
    const etag = 'W/"' + stat.mtimeMs.toString(36) + '-' + stat.size.toString(36) + '"';
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { etag, 'cache-control': 'public, max-age=300' }).end();
      return;
    }
    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('not found');
        return;
      }
      const ext = path.extname(filePath);
      const isHtml = ext === '.html' || pathname === '/';
      const compressible = /^(text\/|application\/(javascript|json)|image\/svg)/.test(MIME[ext] || '') || isHtml;
      const wantsGzip = compressible && /gzip/.test(String(req.headers['accept-encoding'] || ''));
      const body = wantsGzip ? gzipFor(filePath, stat) : data;
      const headers = {
        'content-type': MIME[ext] || 'application/octet-stream',
        etag,
        // الصفحة نفسها بتتأكد كل مرة، والملفات الثابتة بتتكاش 5 دقايق
        'cache-control': isHtml ? 'no-cache' : 'public, max-age=300',
        vary: 'accept-encoding',
      };
      if (wantsGzip) headers['content-encoding'] = 'gzip';
      res.writeHead(200, headers);
      res.end(body);
    });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  try {
    if (pathname === '/api/health') {
      return sendJson(res, 200, { ok: true, service: 'siyouf-al-salatin', time: Date.now() });
    }

    if (pathname === '/api/register' && req.method === 'POST') {
      const body = await readBody(req);
      const created = game.createAccount(db, body.name);
      return sendJson(res, 200, { ok: true, ...created });
    }

    if (pathname === '/api/state' && req.method === 'GET') {
      const account = requireAccount(req, url);
      return sendJson(res, 200, { ok: true, state: stateFor(account.id) });
    }

    if (pathname === '/api/build' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = game.upgradeBuilding(db, account.id, String(body.key || ''));
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/train' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = game.trainTroops(db, account.id, String(body.key || ''), body.count);
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/speedup' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = game.speedUp(db, account.id, Number(body.jobId));
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/quest/claim' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = game.claimQuest(db, account.id, String(body.key || ''));
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/starter/claim' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = game.claimStarter(db, account.id, String(body.key || ''));
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/hero/recruit' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const result = game.recruitHero(db, account.id);
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/hero/skill' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = game.upgradeHeroSkill(db, account.id, String(body.key || ''), Number(body.idx));
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/spin' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const result = game.doSpin(db, account.id);
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/achievements/claim' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = game.claimAchievement(db, account.id, String(body.key || ''));
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/event/goal' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const result = game.claimEventGoal(db, account.id);
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/starter/finish' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const result = game.claimStarterFinish(db, account.id);
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/battle/preview' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = game.previewAttack(db, account.id, String(body.targetId || ''));
      return sendJson(res, 200, result);
    }

    if (pathname === '/api/chapter/claim' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = game.claimChapter(db, account.id, String(body.key || ''));
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/chapter/finish' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const result = game.claimChapterFinish(db, account.id);
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/gift/claim' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const result = game.claimStarterGift(db, account.id);
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/topup/request' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = game.requestTopup(db, account.id, body.note, body.amount);
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/map/occupy' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = world.occupyField(db, account.id, String(body.tileId || ''));
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/map/release' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = world.releaseField(db, account.id, String(body.tileId || ''));
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/pvp/scout' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = world.scoutCity(db, account.id, String(body.tileId || ''));
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/pvp/attack' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = world.attackCity(db, account.id, String(body.tileId || ''), body.troops);
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/alliance/create' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = world.createAlliance(db, account.id, body.name, body.tag);
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/alliance/join' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = world.joinAlliance(db, account.id, body.tag);
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/alliance/leave' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const result = world.leaveAlliance(db, account.id);
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/alliance/chat' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = world.allianceChat(db, account.id, body.text);
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/alliance/help' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = world.helpJob(db, account.id, body.jobId);
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/research' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = game.startResearch(db, account.id, String(body.key || ''));
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/traps' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = game.craftTraps(db, account.id, body.count);
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/alliance/war' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = world.declareWar(db, account.id, body.tag);
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/alliance/support' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = world.sendSupport(db, account.id, String(body.accountId || ''), body.troops);
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/alliance/recall' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const result = world.recallSupport(db, account.id);
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/hero/upgrade' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = game.upgradeHero(db, account.id, String(body.key || ''));
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/hunt' && req.method === 'POST') {
      const account = requireAccount(req, url);
      return sendJson(res, 200, { ok: true, ...game.huntTargets(db, account.id) });
    }

    if (pathname === '/api/battle' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const body = await readBody(req);
      const result = game.attack(db, account.id, String(body.targetId || ''));
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    // إدارة: منح دولار/موارد لحساب. محتاج هيدر x-admin-token
    if (pathname === '/api/admin/grant' && req.method === 'POST') {
      if ((req.headers['x-admin-token'] || '') !== ADMIN_TOKEN) {
        return sendJson(res, 403, { ok: false, error: 'مش مصرّح' });
      }
      const body = await readBody(req);
      const result = game.grantCurrency(
        db, String(body.accountId || ''), body.dollars, body.resources, body.note
      );
      return sendJson(res, 200, result);
    }

    if (pathname === '/api/admin/requests' && req.method === 'GET') {
      if ((req.headers['x-admin-token'] || '') !== ADMIN_TOKEN) {
        return sendJson(res, 403, { ok: false, error: 'مش مصرّح' });
      }
      const status = url.searchParams.get('status') || 'pending';
      return sendJson(res, 200, { ok: true, requests: game.listTopupRequests(db, status) });
    }

    if (pathname === '/api/admin/config' && req.method === 'GET') {
      if ((req.headers['x-admin-token'] || '') !== ADMIN_TOKEN) {
        return sendJson(res, 403, { ok: false, error: 'مش مصرّح' });
      }
      return sendJson(res, 200, { ok: true, config: game.getConfig(db) });
    }

    if (pathname === '/api/admin/config' && req.method === 'POST') {
      if ((req.headers['x-admin-token'] || '') !== ADMIN_TOKEN) {
        return sendJson(res, 403, { ok: false, error: 'مش مصرّح' });
      }
      const body = await readBody(req);
      if (!body.key) return sendJson(res, 400, { ok: false, error: 'اكتب اسم الإعداد' });
      game.setSetting(db, String(body.key), body.value);
      return sendJson(res, 200, { ok: true, config: game.getConfig(db) });
    }

    if (pathname === '/api/admin/accounts' && req.method === 'GET') {
      if ((req.headers['x-admin-token'] || '') !== ADMIN_TOKEN) {
        return sendJson(res, 403, { ok: false, error: 'مش مصرّح' });
      }
      const rows = db.prepare('SELECT id, name, dollars, created_at FROM accounts ORDER BY created_at DESC').all();
      return sendJson(res, 200, { ok: true, accounts: rows });
    }

    if (pathname.startsWith('/api/')) {
      return sendJson(res, 404, { ok: false, error: 'مسار غير معروف' });
    }

    return serveStatic(req, res, pathname);
  } catch (err) {
    if (err instanceof game.GameError) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
    console.error(err);
    return sendJson(res, 500, { ok: false, error: 'خطأ في السيرفر' });
  }
});

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('  سيوف السلاطين — السيرفر شغّال');
  console.log('  http://localhost:' + PORT);
  console.log('  قاعدة البيانات: ' + dbModule.DB_PATH);
  console.log('  توكن الإدارة: ' + ADMIN_TOKEN + '  (هيدر x-admin-token)');
  console.log('');
});

module.exports = server;
