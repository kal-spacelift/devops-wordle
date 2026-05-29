const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
});

pool.on('error', (err) => {
  console.error('[db] idle client error:', err.message);
});

async function query(text, params) {
  return pool.query(text, params);
}

async function ping() {
  const r = await pool.query('SELECT 1 AS ok');
  return r.rows[0].ok === 1;
}

async function initSchema() {
  const exists = await pool.query(
    `SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='users'`
  );
  if (exists.rowCount > 0) return false;
  const sql = fs.readFileSync(path.join(__dirname, '..', 'db', 'init.sql'), 'utf8');
  await pool.query(sql);
  return true;
}

async function waitForDb(maxAttempts = 30, delayMs = 1_000) {
  for (let i = 1; i <= maxAttempts; i++) {
    try {
      await ping();
      return;
    } catch (e) {
      if (i === maxAttempts) throw e;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

module.exports = { pool, query, ping, initSchema, waitForDb };
