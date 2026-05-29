const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const cookieParser = require('cookie-parser');

// Mock the db before loading routes. require() caches by path, so the route
// modules will see this same module instance.
const db = require('../src/db');
const userTable = new Map(); // username -> row
let nextId = 1;

db.query = async (text, params) => {
  if (/^SELECT\s+id,\s+username,\s+session_token/i.test(text)) {
    const name = params[0];
    if (userTable.has(name)) {
      return { rowCount: 1, rows: [userTable.get(name)] };
    }
    return { rowCount: 0, rows: [] };
  }
  if (/^INSERT INTO users/i.test(text)) {
    const [username, token] = params;
    const row = {
      id: nextId++,
      username,
      session_token: token,
      total_score: 0,
      best_streak: 0,
      current_streak: 0,
    };
    userTable.set(username, row);
    return { rowCount: 1, rows: [row] };
  }
  throw new Error('Unhandled query in mock: ' + text);
};

const { router } = require('../src/routes/session');

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api', router);
  return app;
}

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, () => resolve(server));
  });
}

function request(server, method, path, body) {
  return new Promise((resolve, reject) => {
    const port = server.address().port;
    const data = body ? Buffer.from(JSON.stringify(body)) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method,
        headers: {
          'content-type': 'application/json',
          ...(data ? { 'content-length': data.length } : {}),
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buf = Buffer.concat(chunks).toString('utf8');
          let parsed = null;
          try { parsed = buf ? JSON.parse(buf) : null; } catch {}
          resolve({
            status: res.statusCode,
            body: parsed,
            headers: res.headers,
            cookies: res.headers['set-cookie'] || [],
          });
        });
      }
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

test('POST /api/session rejects bad usernames with 400', async (t) => {
  const server = await listen(buildApp());
  t.after(() => new Promise((r) => server.close(r)));

  const cases = [
    { username: '' },             // too short
    { username: 'a' },            // < 2
    { username: 'toolong1' },     // > 6
    { username: 'bad!!' },        // invalid chars
    { username: 'fuk' },          // profane
    { username: 'h1tler' },       // profane (normalized)
  ];
  for (const body of cases) {
    const r = await request(server, 'POST', '/api/session', body);
    assert.equal(r.status, 400, `expected 400 for ${JSON.stringify(body)}; got ${r.status}`);
    assert.ok(r.body && typeof r.body.error === 'string', 'expected error message');
  }
});

test('POST /api/session creates user with 201 and sets cookie', async (t) => {
  const server = await listen(buildApp());
  t.after(() => new Promise((r) => server.close(r)));

  const r = await request(server, 'POST', '/api/session', { username: 'kal' });
  assert.equal(r.status, 201);
  assert.equal(r.body.username, 'kal');
  assert.equal(r.body.total_score, 0);
  assert.ok(r.cookies.some((c) => c.startsWith('dw_session=')), 'dw_session cookie should be set');
  assert.ok(r.cookies.some((c) => /HttpOnly/i.test(c)), 'cookie should be HttpOnly');
  assert.ok(r.cookies.some((c) => /SameSite=Lax/i.test(c)), 'cookie should be SameSite=Lax');
});

test('POST /api/session returns 200 + same data for existing user (idempotent resume)', async (t) => {
  const server = await listen(buildApp());
  t.after(() => new Promise((r) => server.close(r)));

  const first = await request(server, 'POST', '/api/session', { username: 'ops42' });
  assert.equal(first.status, 201);
  const second = await request(server, 'POST', '/api/session', { username: 'ops42' });
  assert.equal(second.status, 200);
  assert.equal(second.body.username, 'ops42');
});
