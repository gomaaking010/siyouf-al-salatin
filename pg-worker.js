'use strict';

// عمّال قاعدة البيانات: بيشغّل استعلامات Postgres في ثريد منفصل،
// والثريد الرئيسي بيستنى الرد بشكل متزامن (زي ما كود اللعبة متعوّد على SQLite).
// DATABASE_URL يبدأ بـ postgres:// → مكتبة pg.

const { parentPort, workerData } = require('worker_threads');

const reqBuf = new Uint8Array(workerData.reqBuf);
const resBuf = new Uint8Array(workerData.resBuf);

let backend = null;
let ready = null;

function readRequest(len) {
  const bytes = Buffer.from(reqBuf.buffer, 0, len);
  return JSON.parse(bytes.toString('utf8'));
}

// ctrl لكل استعلام لوحده: [0]=خلص، [1]=طول الرد، [2]=في خطأ
function writeResponse(ctrl, payload, isError) {
  let out = Buffer.from(JSON.stringify(payload), 'utf8');
  let failed = isError;
  if (out.length > resBuf.byteLength) {
    out = Buffer.from(JSON.stringify({ error: 'response too large for shared buffer' }), 'utf8');
    failed = true;
  }
  resBuf.set(out);
  Atomics.store(ctrl, 1, out.length);
  Atomics.store(ctrl, 2, failed ? 1 : 0);
  Atomics.store(ctrl, 0, 1);
  Atomics.notify(ctrl, 0);
}

async function initPostgres(url) {
  const pg = require('pg');
  // الأرقام الراجعة من COUNT/SUM بتيجي كنص في pg — نرجّعها أرقام
  pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v)));
  pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
  const pool = new pg.Pool({
    connectionString: url,
    max: Number(process.env.PG_POOL_MAX || 4),
    ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false },
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000,
  });
  pool.on('error', (err) => {
    console.error('[pg-worker] pool error:', err.message);
  });
  return {
    async query(sql, params) {
      const res = await pool.query(sql, params || []);
      return { rows: res.rows, rowCount: res.rowCount };
    },
  };
}

function startBackend() {
  return initPostgres(workerData.databaseUrl);
}

ready = startBackend().then(
  (b) => {
    backend = b;
    return null;
  },
  (err) => err
);

parentPort.on('message', async (msg) => {
  if (!msg || !msg.ctrl) return;
  const ctrl = new Int32Array(msg.ctrl);
  const initErr = await ready;
  if (initErr) {
    writeResponse(ctrl, { error: 'db init failed: ' + initErr.message }, true);
    return;
  }
  let req;
  try {
    req = readRequest(msg.len);
  } catch (err) {
    writeResponse(ctrl, { error: 'bad request: ' + err.message }, true);
    return;
  }
  const t0 = Date.now();
  if (process.env.PG_DEBUG) console.error('[pg] >', req.sql.slice(0, 120).replace(/\s+/g, ' '), JSON.stringify(req.params || []).slice(0, 120));
  try {
    const res = await backend.query(req.sql, req.params);
    if (process.env.PG_DEBUG) console.error('[pg] <', Date.now() - t0 + 'ms', res.rows.length + ' rows');
    writeResponse(ctrl, { rows: res.rows, rowCount: res.rowCount }, false);
  } catch (err) {
    writeResponse(ctrl, { error: err.message, code: err.code }, true);
  }
});
