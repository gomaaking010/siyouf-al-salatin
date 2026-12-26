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

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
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
  ensureColumn(db, 'accounts', 'dollars', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'accounts', 'hero_level', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'accounts', 'hero_xp', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'accounts', 'last_daily_day', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'accounts', 'starter_claimed', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'cities', 'iron', 'REAL NOT NULL DEFAULT 0');
  ensureColumn(db, 'cities', 'silver', 'REAL NOT NULL DEFAULT 0');
  ensureColumn(db, 'accounts', 'shield_until', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'accounts', 'tile_id', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'heroes', 'level', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'heroes', 'xp', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'cities', 'traps', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'accounts', 'vip_points', 'INTEGER NOT NULL DEFAULT 0');
}

function open(dbPath = DB_PATH) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

module.exports = { open, DB_PATH, SCHEMA };
