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

const crypto = require('crypto');

const db = dbModule.open();
game.setFieldRateProvider(world.fieldRates);
// تحالفات جاهزة عشان اللاعب الجديد يلاقي حاجة ينضم لها
try {
  world.seedAlliances(db);
} catch (err) {
  console.error('[server] seed alliances failed:', err.message);
}

// ---------- جلسات لوحة الإدارة ----------
// الباسورد بيتخزن مشفّر (scrypt) في جدول settings، والجلسة توكن عشوائي بمدة 30 يوم.
const ADMIN_SESSION_DAYS = 30;

function adminPasswordRow() {
  return db.prepare("SELECT value FROM settings WHERE key = 'admin_password'").get();
}

function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), salt, 32).toString('hex');
}

function setAdminPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const value = salt + ':' + hashPassword(password, salt);
  db.prepare("INSERT INTO settings (key, value) VALUES ('admin_password', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(value);
}

function checkAdminPassword(password) {
  const row = adminPasswordRow();
  if (!row) return false;
  const [salt, hash] = String(row.value).split(':');
  if (!salt || !hash) return false;
  const test = hashPassword(password, salt);
  const a = Buffer.from(test, 'hex');
  const b = Buffer.from(hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function createAdminSession() {
  const token = crypto.randomBytes(24).toString('hex');
  const now = Date.now();
  db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?').run(now);
  db.prepare('INSERT INTO admin_sessions (token, created_at, expires_at) VALUES (?, ?, ?)')
    .run(token, now, now + ADMIN_SESSION_DAYS * 24 * 3600 * 1000);
  return token;
}

function sessionValid(token) {
  if (!token) return false;
  const row = db.prepare('SELECT expires_at FROM admin_sessions WHERE token = ?').get(token);
  return !!(row && row.expires_at > Date.now());
}

function bearer(req) {
  const raw = String(req.headers.authorization || '');
  const match = raw.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

// الإدارة بتتقبل توكن السيرفر (للسكربتات) أو جلسة لوحة الإدارة
function isAdmin(req) {
  if ((req.headers['x-admin-token'] || '') === ADMIN_TOKEN) return true;
  return sessionValid(bearer(req));
}

// حد لمحاولات الدخول على الإدارة: 8 محاولات كل 10 دقايق لكل IP
const ADMIN_TRIES = new Map();
const ADMIN_WINDOW_MS = 10 * 60 * 1000;
const ADMIN_MAX_TRIES = 8;

function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || (req.socket && req.socket.remoteAddress) || 'unknown';
}

function adminThrottled(req) {
  const ip = clientIp(req);
  const now = Date.now();
  const row = ADMIN_TRIES.get(ip);
  if (!row || row.resetAt <= now) return false;
  return row.count >= ADMIN_MAX_TRIES;
}

function noteAdminTry(req) {
  const ip = clientIp(req);
  const now = Date.now();
  const row = ADMIN_TRIES.get(ip);
  if (!row || row.resetAt <= now) {
    ADMIN_TRIES.set(ip, { count: 1, resetAt: now + ADMIN_WINDOW_MS });
    if (ADMIN_TRIES.size > 500) {
      for (const [key, value] of ADMIN_TRIES) {
        if (value.resetAt <= now) ADMIN_TRIES.delete(key);
      }
    }
    return;
  }
  row.count += 1;
}

function adminClearTries(req) {
  ADMIN_TRIES.delete(clientIp(req));
}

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

// بصمة الملف الثابت عشان المتصفح ما يخلطش نسخة قديمة من main.js مع صفحة جديدة
function assetStamp(name) {
  try {
    const st = fs.statSync(path.join(PUBLIC_DIR, name));
    return st.mtimeMs.toString(36) + '-' + st.size.toString(36);
  } catch (err) {
    return '';
  }
}

function stampHtml(html) {
  return html.replace(/(["'])\/(main\.js|theme\.css)\1/g, (whole, quote, name) => {
    const stamp = assetStamp(name);
    return stamp ? `${quote}/${name}?v=${stamp}${quote}` : whole;
  });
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
      let body;
      if (isHtml) {
        const stamped = Buffer.from(stampHtml(data.toString('utf8')), 'utf8');
        body = wantsGzip ? zlib.gzipSync(stamped, { level: 9 }) : stamped;
      } else {
        body = wantsGzip ? gzipFor(filePath, stat) : data;
      }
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
      const created = game.createAccount(db, body.name, body.ref);
      return sendJson(res, 200, { ok: true, ...created });
    }

    // دعوة: بيرجّع اسم صاحب الدعوة بس عشان شاشة البداية تقول «فلان دعاك»
    if (pathname === '/api/invite' && req.method === 'GET') {
      const code = url.searchParams.get('ref') || '';
      const name = game.inviterName(db, code);
      return sendJson(res, 200, { ok: true, name: name || null });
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

    if (pathname === '/api/campaign/day' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const result = game.claimCampaignDay(db, account.id);
      return sendJson(res, 200, { ...result, state: stateFor(account.id) });
    }

    if (pathname === '/api/campaign/finish' && req.method === 'POST') {
      const account = requireAccount(req, url);
      const result = game.claimCampaignFinish(db, account.id);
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
      if (!isAdmin(req)) {
        return sendJson(res, 403, { ok: false, error: 'مش مصرّح' });
      }
      const body = await readBody(req);
      const result = game.grantCurrency(
        db, String(body.accountId || ''), body.dollars, body.resources, body.note
      );
      return sendJson(res, 200, result);
    }

    if (pathname === '/api/admin/requests' && req.method === 'GET') {
      if (!isAdmin(req)) {
        return sendJson(res, 403, { ok: false, error: 'مش مصرّح' });
      }
      const status = url.searchParams.get('status') || 'pending';
      return sendJson(res, 200, { ok: true, requests: game.listTopupRequests(db, status) });
    }

    if (pathname === '/api/admin/config' && req.method === 'GET') {
      if (!isAdmin(req)) {
        return sendJson(res, 403, { ok: false, error: 'مش مصرّح' });
      }
      return sendJson(res, 200, { ok: true, config: game.getConfig(db) });
    }

    if (pathname === '/api/admin/config' && req.method === 'POST') {
      if (!isAdmin(req)) {
        return sendJson(res, 403, { ok: false, error: 'مش مصرّح' });
      }
      const body = await readBody(req);
      if (!body.key) return sendJson(res, 400, { ok: false, error: 'اكتب اسم الإعداد' });
      game.setSetting(db, String(body.key), body.value);
      return sendJson(res, 200, { ok: true, config: game.getConfig(db) });
    }

    // هل الإدارة متظبطة؟ (من غير تصريح — عشان الصفحة تعرف تعرض إعداد أو دخول)
    if (pathname === '/api/admin/status' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, configured: !!adminPasswordRow() });
    }

    // أول مرة: اللاعب-المالك بيختار باسورد الإدارة بنفسه
    if (pathname === '/api/admin/setup' && req.method === 'POST') {
      if (adminThrottled(req)) {
        return sendJson(res, 429, { ok: false, error: 'محاولات كتير. استنى 10 دقايق وجرب تاني.' });
      }
      if (adminPasswordRow()) return sendJson(res, 400, { ok: false, error: 'الإدارة متظبطة خلاص — ادخل بالباسورد.' });
      const body = await readBody(req);
      const password = String(body.password || '');
      if (password.length < 6) {
        noteAdminTry(req);
        return sendJson(res, 400, { ok: false, error: 'الباسورد لازم 6 حروف على الأقل.' });
      }
      setAdminPassword(password);
      return sendJson(res, 200, { ok: true, token: createAdminSession() });
    }

    if (pathname === '/api/admin/login' && req.method === 'POST') {
      if (adminThrottled(req)) {
        return sendJson(res, 429, { ok: false, error: 'محاولات كتير. استنى 10 دقايق وجرب تاني.' });
      }
      const body = await readBody(req);
      if (!adminPasswordRow()) return sendJson(res, 400, { ok: false, error: 'الإدارة لسه مش متظبطة — اختار باسورد الأول.' });
      if (!checkAdminPassword(String(body.password || ''))) {
        noteAdminTry(req);
        return sendJson(res, 403, { ok: false, error: 'الباسورد غلط.' });
      }
      adminClearTries(req);
      return sendJson(res, 200, { ok: true, token: createAdminSession() });
    }

    // استرجاع: بيمسح باسورد الإدارة (محتاج توكن السيرفر نفسه)
    if (pathname === '/api/admin/reset' && req.method === 'POST') {
      if ((req.headers['x-admin-token'] || '') !== ADMIN_TOKEN) {
        return sendJson(res, 403, { ok: false, error: 'مش مصرّح' });
      }
      db.prepare("DELETE FROM settings WHERE key = 'admin_password'").run();
      db.prepare('DELETE FROM admin_sessions').run();
      return sendJson(res, 200, { ok: true, message: 'اتمسح باسورد الإدارة — تقدر تظبطه من جديد.' });
    }

    if (pathname === '/api/admin/logout' && req.method === 'POST') {
      const token = bearer(req);
      if (token) db.prepare('DELETE FROM admin_sessions WHERE token = ?').run(token);
      return sendJson(res, 200, { ok: true });
    }

    // تغيير باسورد الإدارة من جوه اللوحة: محتاج جلسة شغالة + الباسورد الحالي
    if (pathname === '/api/admin/change-password' && req.method === 'POST') {
      if (adminThrottled(req)) {
        return sendJson(res, 429, { ok: false, error: 'محاولات كتير. استنى 10 دقايق وجرب تاني.' });
      }
      const session = bearer(req);
      if (!sessionValid(session)) {
        return sendJson(res, 403, { ok: false, error: 'الجلسة انتهت — ادخل بالباسورد من جديد.' });
      }
      const body = await readBody(req);
      const currentPass = String(body.current || '');
      const nextPass = String(body.next || '');
      if (!checkAdminPassword(currentPass)) {
        noteAdminTry(req);
        return sendJson(res, 403, { ok: false, error: 'الباسورد الحالي غلط.' });
      }
      if (nextPass.length < 6) {
        return sendJson(res, 400, { ok: false, error: 'الباسورد الجديد لازم 6 حروف على الأقل.' });
      }
      if (nextPass === currentPass) {
        return sendJson(res, 400, { ok: false, error: 'الباسورد الجديد زي القديم — اختار واحد تاني.' });
      }
      setAdminPassword(nextPass);
      adminClearTries(req);
      // أي جلسة تانية تتقفل، والجلسة اللي بيغيّر منها تفضل شغالة
      db.prepare('DELETE FROM admin_sessions WHERE token != ?').run(session);
      return sendJson(res, 200, { ok: true, message: 'اتغير الباسورد. أي جلسة تانية كانت مفتوحة اتقفلت.' });
    }

    if (pathname === '/api/admin/accounts' && req.method === 'GET') {
      if (!isAdmin(req)) {
        return sendJson(res, 403, { ok: false, error: 'مش مصرّح' });
      }
      const rows = db
        .prepare("SELECT id, name, dollars, created_at FROM accounts WHERE id NOT LIKE 'npc-%' ORDER BY created_at DESC")
        .all();
      return sendJson(res, 200, { ok: true, accounts: rows });
    }

    // فحص: التحكم في درع اللاعب الجديد (عشان اختبار PvP على السيرفر الحقيقي)
    if (pathname === '/api/admin/shield' && req.method === 'POST') {
      if (!isAdmin(req)) {
        return sendJson(res, 403, { ok: false, error: 'مش مصرّح' });
      }
      const body = await readBody(req);
      if (!body.accountId) return sendJson(res, 400, { ok: false, error: 'اكتب رقم الحساب' });
      const hours = Number(body.hours) || 0;
      const until = hours > 0 ? Date.now() + hours * 3600 * 1000 : 0;
      db.prepare('UPDATE accounts SET shield_until = ? WHERE id = ?').run(until, String(body.accountId));
      return sendJson(res, 200, { ok: true, accountId: body.accountId, shieldUntil: until });
    }

    // إرجاع خسائر آخر هجوم دفاعي على حساب (تعويض لو اختبار غلط ضرب لاعب حقيقي)
    if (pathname === '/api/admin/undo-defense' && req.method === 'POST') {
      if (!isAdmin(req)) {
        return sendJson(res, 403, { ok: false, error: 'مش مصرّح' });
      }
      const body = await readBody(req);
      const accountId = String(body.accountId || '');
      if (!accountId) return sendJson(res, 400, { ok: false, error: 'اكتب رقم الحساب' });
      const rows = db.prepare('SELECT id, ts, payload FROM reports WHERE account_id = ? ORDER BY ts DESC LIMIT 20').all(accountId);
      let row = null;
      let payload = null;
      for (const r of rows) {
        let parsed = null;
        try { parsed = JSON.parse(r.payload || '{}'); } catch (err) { parsed = null; }
        if (parsed && parsed.kind === 'defense') { row = r; payload = parsed; break; }
      }
      if (!row) return sendJson(res, 200, { ok: true, found: false });
      if (payload.reversedAt) {
        return sendJson(res, 200, { ok: true, found: true, already: true, reportId: row.id, losses: payload.losses || {}, loot: payload.loot || {} });
      }
      if (body.dryRun !== false) {
        return sendJson(res, 200, { ok: true, found: true, dryRun: true, reportId: row.id, ts: row.ts, lines: payload.lines || [], losses: payload.losses || {}, loot: payload.loot || {} });
      }
      const losses = payload.losses || {};
      for (const key of Object.keys(game.TROOPS)) {
        const count = Math.floor(Number(losses[key]) || 0);
        if (count <= 0) continue;
        db.prepare(
          'INSERT INTO troops (account_id, key, count) VALUES (?, ?, ?) ON CONFLICT(account_id, key) DO UPDATE SET count = count + excluded.count'
        ).run(accountId, key, count);
      }
      const sets = [];
      const values = [];
      for (const res of game.RESOURCES) {
        const amount = Math.floor(Number((payload.loot || {})[res]) || 0);
        if (amount > 0) { sets.push(`${res} = ${res} + ?`); values.push(amount); }
      }
      if (sets.length) db.prepare(`UPDATE cities SET ${sets.join(', ')} WHERE account_id = ?`).run(...values, accountId);
      payload.reversedAt = Date.now();
      db.prepare('UPDATE reports SET payload = ? WHERE id = ?').run(JSON.stringify(payload), row.id);
      return sendJson(res, 200, { ok: true, restored: true, reportId: row.id, losses, loot: payload.loot || {} });
    }

    // تنظيف حسابات الفحص (أسماء السكربتات بس، وآخر 24 ساعة) — dryRun افتراضيًا
    if (pathname === '/api/admin/purge' && req.method === 'POST') {
      if (!isAdmin(req)) {
        return sendJson(res, 403, { ok: false, error: 'مش مصرّح' });
      }
      const body = await readBody(req);
      const dryRun = body.dryRun !== false;
      const hours = Number(body.hours) > 0 ? Number(body.hours) : 24;
      const since = Date.now() - hours * 3600 * 1000;
      const patterns = [
        'فحص %', 'فرسان %', 'رامي %', 'عدو %', 'لسه بيدور %',
        'إمارة النخيل%', 'إمارة البداية%', 'إمارة الخصم%', 'إمارة العدو%',
        'قايد %', 'خصم %', 'فارس %', 'حارس %', 'جيش الشمال %', 'جيش الجنوب %',
      ];
      const explicit = Array.isArray(body.ids) ? body.ids.map(String) : [];
      let rows;
      if (explicit.length) {
        const marks = explicit.map(() => '?').join(',');
        rows = db
          .prepare(`SELECT id, name, created_at FROM accounts WHERE id IN (${marks}) AND id NOT LIKE 'npc-%' ORDER BY created_at`)
          .all(...explicit);
      } else {
        const where = patterns.map(() => 'name LIKE ?').join(' OR ');
        rows = db
          .prepare(
            `SELECT id, name, created_at FROM accounts WHERE created_at >= ? AND id NOT LIKE 'npc-%' AND (${where}) ORDER BY created_at`
          )
          .all(since, ...patterns);
      }
      const ids = rows.map((row) => row.id);

      if (!ids.length) return sendJson(res, 200, { ok: true, dryRun, accounts: [], alliances: [] });

      const marks = ids.map(() => '?').join(',');
      const perAccount = [
        'cities', 'buildings', 'troops', 'reports', 'quests', 'daily_claims',
        'topup_requests', 'wallet_log', 'heroes', 'hero_skills', 'research',
        'occupations', 'event_claims', 'raid_clock', 'alliance_messages',
        'war_points', 'alliance_members',
      ];
      const emptyAlliances = db
        .prepare(
          `SELECT al.id, al.tag, al.name FROM alliances al
            WHERE NOT EXISTS (SELECT 1 FROM alliance_members m WHERE m.alliance_id = al.id AND m.account_id NOT IN (${marks}))`
        )
        .all(...ids);

      if (dryRun) {
        const counts = {};
        for (const table of perAccount) {
          counts[table] = db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE account_id IN (${marks})`).get(...ids).n;
        }
        counts.jobs = db.prepare(`SELECT COUNT(*) AS n FROM jobs WHERE account_id IN (${marks})`).get(...ids).n;
        counts.marches = db.prepare(`SELECT COUNT(*) AS n FROM marches WHERE attacker_id IN (${marks}) OR defender_id IN (${marks})`).get(...ids, ...ids).n;
        counts.supports = db.prepare(`SELECT COUNT(*) AS n FROM supports WHERE from_id IN (${marks}) OR to_id IN (${marks})`).get(...ids, ...ids).n;
        return sendJson(res, 200, { ok: true, dryRun, accounts: rows, alliances: emptyAlliances, counts });
      }

      const jobIds = db.prepare(`SELECT id FROM jobs WHERE account_id IN (${marks})`).all(...ids).map((r) => r.id);
      if (jobIds.length) {
        const jobMarks = jobIds.map(() => '?').join(',');
        db.prepare(`DELETE FROM job_helps WHERE job_id IN (${jobMarks})`).run(...jobIds);
      }
      db.prepare(`DELETE FROM marches WHERE attacker_id IN (${marks}) OR defender_id IN (${marks})`).run(...ids, ...ids);
      db.prepare(`DELETE FROM supports WHERE from_id IN (${marks}) OR to_id IN (${marks})`).run(...ids, ...ids);
      for (const table of perAccount) {
        db.prepare(`DELETE FROM ${table} WHERE account_id IN (${marks})`).run(...ids);
      }
      db.prepare(`DELETE FROM jobs WHERE account_id IN (${marks})`).run(...ids);

      const orphanIds = emptyAlliances.map((a) => a.id);
      if (orphanIds.length) {
        const aMarks = orphanIds.map(() => '?').join(',');
        const warIds = db
          .prepare(`SELECT id FROM alliance_wars WHERE attacker_id IN (${aMarks}) OR defender_id IN (${aMarks})`)
          .all(...orphanIds, ...orphanIds)
          .map((r) => r.id);
        if (warIds.length) {
          const wMarks = warIds.map(() => '?').join(',');
          db.prepare(`DELETE FROM war_points WHERE war_id IN (${wMarks})`).run(...warIds);
          db.prepare(`DELETE FROM alliance_wars WHERE id IN (${wMarks})`).run(...warIds);
        }
        db.prepare(`DELETE FROM alliance_messages WHERE alliance_id IN (${aMarks})`).run(...orphanIds);
        db.prepare(`DELETE FROM alliances WHERE id IN (${aMarks})`).run(...orphanIds);
      }

      db.prepare(`DELETE FROM accounts WHERE id IN (${marks})`).run(...ids);
      return sendJson(res, 200, { ok: true, dryRun: false, removedAccounts: rows.length, removedAlliances: orphanIds.length, accounts: rows });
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
