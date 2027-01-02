'use strict';

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = process.env.GAME_DB || path.join(__dirname, 'data', 'game.db');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS accounts (
  id             TEXT PRIMARY KEY,
  token          TEXT NOT NULL UNIQUE,
  name           TEXT NOT NULL,
  dollars        INTEGER NOT NULL DEFAULT 0,
  created_at     INTEGER NOT NULL,
  hero_level     INTEGER NOT NULL DEFAULT 1,
  hero_xp        INTEGER NOT NULL DEFAULT 0,
  last_daily_day TEXT NOT NULL DEFAULT '',
  starter_claimed INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS cities (
  account_id TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  gold       REAL NOT NULL,
  food       REAL NOT NULL,
  wood       REAL NOT NULL,
  iron       REAL NOT NULL DEFAULT 0,
  silver     REAL NOT NULL DEFAULT 0,
  last_tick  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS buildings (
  account_id TEXT NOT NULL,
  key        TEXT NOT NULL,
  level      INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (account_id, key)
);

CREATE TABLE IF NOT EXISTS troops (
  account_id TEXT NOT NULL,
  key        TEXT NOT NULL,
  count      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (account_id, key)
);

CREATE TABLE IF NOT EXISTS jobs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL,
  kind       TEXT NOT NULL,
  key        TEXT NOT NULL,
  count      INTEGER NOT NULL DEFAULT 1,
  start_at   INTEGER NOT NULL,
  finish_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS reports (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL,
  ts         INTEGER NOT NULL,
  payload    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quests (
  account_id TEXT NOT NULL,
  day        TEXT NOT NULL,
  key        TEXT NOT NULL,
  progress   INTEGER NOT NULL DEFAULT 0,
  claimed    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (account_id, day, key)
);

CREATE TABLE IF NOT EXISTS daily_claims (
  account_id TEXT NOT NULL,
  day        TEXT NOT NULL,
  amount     INTEGER NOT NULL,
  ts         INTEGER NOT NULL,
  PRIMARY KEY (account_id, day)
);

CREATE TABLE IF NOT EXISTS topup_requests (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id  TEXT NOT NULL,
  ts          INTEGER NOT NULL,
  amount_hint TEXT,
  note        TEXT,
  status      TEXT NOT NULL DEFAULT 'pending',
  handled_at  INTEGER
);

CREATE TABLE IF NOT EXISTS wallet_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL,
  ts         INTEGER NOT NULL,
  amount     INTEGER NOT NULL,
  source     TEXT NOT NULL,
  note       TEXT
);

CREATE TABLE IF NOT EXISTS heroes (
  account_id TEXT NOT NULL,
  key        TEXT NOT NULL,
  obtained_at INTEGER NOT NULL,
  level      INTEGER NOT NULL DEFAULT 1,
  xp         INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (account_id, key)
);

CREATE TABLE IF NOT EXISTS hero_skills (
  account_id TEXT NOT NULL,
  hero_key   TEXT NOT NULL,
  idx        INTEGER NOT NULL,
  level      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (account_id, hero_key, idx)
);

CREATE TABLE IF NOT EXISTS alliances (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  tag        TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  owner_id   TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS alliance_members (
  account_id  TEXT PRIMARY KEY,
  alliance_id INTEGER NOT NULL,
  role        TEXT NOT NULL DEFAULT 'member',
  joined_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS alliance_messages (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  alliance_id INTEGER NOT NULL,
  account_id  TEXT NOT NULL,
  text        TEXT NOT NULL,
  ts          INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS occupations (
  tile_id    TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  since      INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS marches (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  kind        TEXT NOT NULL,
  attacker_id TEXT NOT NULL,
  defender_id TEXT,
  tile_id     TEXT,
  troops      TEXT,
  depart_at   INTEGER NOT NULL,
  arrive_at   INTEGER NOT NULL,
  status      TEXT NOT NULL DEFAULT 'marching',
  resolved_at INTEGER
);

CREATE TABLE IF NOT EXISTS research (
  account_id TEXT NOT NULL,
  key        TEXT NOT NULL,
  level      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (account_id, key)
);

CREATE TABLE IF NOT EXISTS alliance_wars (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  attacker_id INTEGER NOT NULL,
  defender_id INTEGER NOT NULL,
  start_at    INTEGER NOT NULL,
  end_at      INTEGER NOT NULL,
  score_a     INTEGER NOT NULL DEFAULT 0,
  score_b     INTEGER NOT NULL DEFAULT 0,
  status      TEXT NOT NULL DEFAULT 'active',
  rewarded    INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS war_points (
  war_id      INTEGER NOT NULL,
  account_id  TEXT NOT NULL,
  points      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (war_id, account_id)
);

CREATE TABLE IF NOT EXISTS supports (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  from_id    TEXT NOT NULL,
  to_id      TEXT NOT NULL,
  troops     TEXT NOT NULL,
  ts         INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS job_helps (
  job_id    INTEGER NOT NULL,
  helper_id TEXT NOT NULL,
  ts        INTEGER NOT NULL,
  PRIMARY KEY (job_id, helper_id)
);

CREATE TABLE IF NOT EXISTS event_claims (
  account_id TEXT NOT NULL,
  day        TEXT NOT NULL,
  event_key  TEXT NOT NULL,
  ts         INTEGER NOT NULL,
  PRIMARY KEY (account_id, day, event_key)
);

CREATE TABLE IF NOT EXISTS raid_clock (
  account_id TEXT PRIMARY KEY,
  next_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- جلسات لوحة الإدارة (توكن مؤقت بدل ما نديله توكن السيرفر)
CREATE TABLE IF NOT EXISTS admin_sessions (
  token      TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_jobs_account ON jobs(account_id);
CREATE INDEX IF NOT EXISTS idx_reports_account ON reports(account_id, ts DESC);
CREATE INDEX IF NOT EXISTS idx_topup_status ON topup_requests(status, ts DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_log_account ON wallet_log(account_id, ts DESC);
`;

function ensureColumn(db, table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!columns.some((col) => col.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function migrate(db) {
  // قواعد بيانات قديمة كانت بتسمي عملة اللعبة gems
  const columns = db.prepare('PRAGMA table_info(accounts)').all();
  const hasOld = columns.some((col) => col.name === 'gems');
  const hasNew = columns.some((col) => col.name === 'dollars');
  if (hasOld && !hasNew) {
    db.exec('ALTER TABLE accounts ADD COLUMN dollars INTEGER NOT NULL DEFAULT 0');
    db.exec('UPDATE accounts SET dollars = gems');
  }
  ensureColumn(db, 'accounts', 'dollars', 'BIGINT NOT NULL DEFAULT 0');
  ensureColumn(db, 'accounts', 'hero_level', 'BIGINT NOT NULL DEFAULT 1');
  ensureColumn(db, 'accounts', 'hero_xp', 'BIGINT NOT NULL DEFAULT 0');
  ensureColumn(db, 'accounts', 'last_daily_day', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'accounts', 'starter_claimed', 'BIGINT NOT NULL DEFAULT 0');
  ensureColumn(db, 'cities', 'iron', 'REAL NOT NULL DEFAULT 0');
  ensureColumn(db, 'cities', 'silver', 'REAL NOT NULL DEFAULT 0');
  ensureColumn(db, 'accounts', 'shield_until', 'BIGINT NOT NULL DEFAULT 0');
  ensureColumn(db, 'accounts', 'tile_id', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'heroes', 'level', 'BIGINT NOT NULL DEFAULT 1');
  ensureColumn(db, 'heroes', 'xp', 'BIGINT NOT NULL DEFAULT 0');
  ensureColumn(db, 'cities', 'traps', 'BIGINT NOT NULL DEFAULT 0');
  ensureColumn(db, 'accounts', 'vip_points', 'BIGINT NOT NULL DEFAULT 0');
  ensureColumn(db, 'accounts', 'referred_by', "TEXT NOT NULL DEFAULT ''");
}

// ===== Postgres =====
// لو فيه DATABASE_URL بنشتغل على Postgres مستضاف (Neon/Supabase/Render)،
// ولو مفيش بنفضل على SQLite محليًا (نفس السلوك القديم بالظبط).

const ID_TABLES = new Set([
  'jobs',
  'reports',
  'topup_requests',
  'wallet_log',
  'alliances',
  'alliance_messages',
  'marches',
  'alliance_wars',
  'supports',
]);

function splitStatements(sqlText) {
  return sqlText
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function pgSchema() {
  return SCHEMA.replace(/INTEGER PRIMARY KEY AUTOINCREMENT/g, 'SERIAL PRIMARY KEY')
    .replace(/\bINTEGER\b/g, 'BIGINT')
    .replace(/\bREAL\b/g, 'DOUBLE PRECISION');
}

const PG_MIGRATIONS = [
  ['accounts', 'dollars', 'BIGINT NOT NULL DEFAULT 0'],
  ['accounts', 'hero_level', 'BIGINT NOT NULL DEFAULT 1'],
  ['accounts', 'hero_xp', 'BIGINT NOT NULL DEFAULT 0'],
  ['accounts', 'last_daily_day', "TEXT NOT NULL DEFAULT ''"],
  ['accounts', 'starter_claimed', 'BIGINT NOT NULL DEFAULT 0'],
  ['cities', 'iron', 'DOUBLE PRECISION NOT NULL DEFAULT 0'],
  ['cities', 'silver', 'DOUBLE PRECISION NOT NULL DEFAULT 0'],
  ['accounts', 'shield_until', 'BIGINT NOT NULL DEFAULT 0'],
  ['accounts', 'tile_id', "TEXT NOT NULL DEFAULT ''"],
  ['heroes', 'level', 'BIGINT NOT NULL DEFAULT 1'],
  ['heroes', 'xp', 'BIGINT NOT NULL DEFAULT 0'],
  ['cities', 'traps', 'BIGINT NOT NULL DEFAULT 0'],
  ['accounts', 'vip_points', 'BIGINT NOT NULL DEFAULT 0'],
  ['accounts', 'referred_by', "TEXT NOT NULL DEFAULT ''"],
];

// بنحوّل الاستعلام من صيغة SQLite (?) لصيغة Postgres ($1, $2 ...)
function toPgSql(sql) {
  let n = 0;
  let text = sql.replace(/\?/g, () => '$' + ++n);
  // SQLite بيدعم min(a,b) و max(a,b) كدالة عادية، Postgres بيسيمها LEAST/GREATEST
  text = text
    .replace(/\bmin\s*\(([^()]*,[^()]*)\)/gi, 'LEAST($1)')
    .replace(/\bmax\s*\(([^()]*,[^()]*)\)/gi, 'GREATEST($1)');
  const insertMatch = text.match(/^\s*insert\s+into\s+([a-z_]+)/i);
  if (insertMatch && /do\s+update\s+set/i.test(text)) {
    const table = insertMatch[1];
    // في Postgres لازم نأهّل العمود باسم الجدول: SET count = troops.count + excluded.count
    text = text.replace(/\bset\s+([a-z_]+)\s*=\s*\1\b/gi, (m, col) => `SET ${col} = ${table}.${col}`);
  }
  if (/^\s*insert\s+into/i.test(text) && !/\breturning\b/i.test(text)) {
    const m = text.match(/^\s*insert\s+into\s+([a-z_]+)/i);
    const table = m ? m[1].toLowerCase() : '';
    if (ID_TABLES.has(table)) return text + ' RETURNING id';
  }
  return text;
}

let sharedPg = null;

function openPostgres(url) {
  if (sharedPg && sharedPg.__url === url) return sharedPg;
  const { Worker } = require('node:worker_threads');
  const reqSab = new SharedArrayBuffer(8 * 1024 * 1024);
  const resSab = new SharedArrayBuffer(32 * 1024 * 1024);
  const reqBuf = new Uint8Array(reqSab);
  const resBuf = new Uint8Array(resSab);

  const worker = new Worker(path.join(__dirname, 'pg-worker.js'), {
    workerData: { reqBuf: reqSab, resBuf: resSab, databaseUrl: url },
  });
  worker.on('error', (err) => console.error('[db] worker error:', err.message));
  worker.on('exit', (code) => console.error('[db] worker exited with code', code));

  function call(sql, params) {
    const payload = Buffer.from(JSON.stringify({ sql, params: params || [] }), 'utf8');
    if (payload.length > reqBuf.byteLength) throw new Error('db: request too large');
    reqBuf.set(payload);
    const ctrlSab = new SharedArrayBuffer(4 * 4);
    const ctrl = new Int32Array(ctrlSab);
    worker.postMessage({ ctrl: ctrlSab, len: payload.length });
    const waited = Atomics.wait(ctrl, 0, 0, 30000);
    if (waited === 'timed-out' || Atomics.load(ctrl, 0) !== 1) {
      throw new Error('db: query timed out');
    }
    const len = Atomics.load(ctrl, 1);
    const isError = Atomics.load(ctrl, 2) === 1;
    const body = JSON.parse(Buffer.from(resBuf.buffer, 0, len).toString('utf8'));
    if (isError) {
      const err = new Error(body.error || 'db: query failed');
      if (body.code) err.code = body.code;
      throw err;
    }
    return body;
  }

  const handle = {
    driver: 'postgres',
    prepare(sql) {
      const text = toPgSql(sql);
      return {
        get(...params) {
          const res = call(text, params);
          return res.rows && res.rows.length ? res.rows[0] : undefined;
        },
        all(...params) {
          const res = call(text, params);
          return res.rows || [];
        },
        run(...params) {
          let res;
          try {
            res = call(text, params);
          } catch (err) {
            // شبكة أمان: لو الجدول مفيهوش عمود id، بنعيد من غير RETURNING id
            if (err && err.code === '42703' && /returning\s+id/i.test(text)) {
              res = call(text.replace(/\s+returning\s+id/i, ''), params);
            } else {
              throw err;
            }
          }
          const row = res.rows && res.rows.length ? res.rows[0] : null;
          return {
            changes: res.rowCount || 0,
            lastInsertRowid: row && row.id !== undefined ? row.id : undefined,
          };
        },
      };
    },
    exec(sqlText) {
      for (const stmt of splitStatements(sqlText)) call(toPgSql(stmt), []);
    },
    // المقبض مشترك بين كل الكود، فإغلاقه من مكان واحد مايصطدمش بالباقي
    close() {
      /* no-op: worker stays alive for the life of the process */
    },
  };

  for (const stmt of splitStatements(pgSchema())) call(stmt, []);
  for (const [table, column, definition] of PG_MIGRATIONS) {
    call(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${column} ${definition}`, []);
  }
  handle.__url = url;
  sharedPg = handle;
  console.log('[db] postgres backend ready');
  return handle;
}

function open(dbPath = DB_PATH) {
  if (process.env.DATABASE_URL) return openPostgres(process.env.DATABASE_URL);
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  migrate(db);
  db.driver = 'sqlite';
  return db;
}

module.exports = { open, openPostgres, DB_PATH, SCHEMA };
