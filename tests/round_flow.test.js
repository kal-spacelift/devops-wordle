// End-to-end round flow over HTTP against a mocked Postgres.
// Covers: session → /api/word → /api/guess → /api/hint → /api/round → /api/leaderboard.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const cookieParser = require('cookie-parser');

const db = require('../src/db');

// --- in-memory pg mock ---
const users = new Map(); // id -> row
const usersByName = new Map(); // username -> row
const usersByToken = new Map(); // token -> row
const rounds = [];
let nextUserId = 1;

function findUserBy(field, value) {
  for (const u of users.values()) if (u[field] === value) return u;
  return null;
}

db.query = async (text, params = []) => {
  if (/^BEGIN|COMMIT|ROLLBACK$/i.test(text.trim())) return { rowCount: 0, rows: [] };
  if (/^SELECT\s+id,\s+username,\s+total_score,\s+best_streak,\s+current_streak\s+FROM users WHERE session_token/i.test(text)) {
    const u = usersByToken.get(params[0]);
    return u ? { rowCount: 1, rows: [u] } : { rowCount: 0, rows: [] };
  }
  if (/^SELECT\s+id,\s+username,\s+session_token/i.test(text)) {
    const u = usersByName.get(params[0]);
    return u ? { rowCount: 1, rows: [u] } : { rowCount: 0, rows: [] };
  }
  if (/^INSERT INTO users/i.test(text)) {
    const [username, token] = params;
    const row = {
      id: nextUserId++,
      username,
      session_token: token,
      total_score: 0,
      best_streak: 0,
      current_streak: 0,
    };
    users.set(row.id, row);
    usersByName.set(username, row);
    usersByToken.set(token, row);
    return { rowCount: 1, rows: [row] };
  }
  if (/^INSERT INTO rounds/i.test(text)) {
    const [user_id, word, guesses, hints_used, won, round_score] = params;
    rounds.push({ user_id, word, guesses, hints_used, won, round_score, played_at: new Date() });
    return { rowCount: 1, rows: [] };
  }
  if (/^UPDATE users SET/i.test(text)) {
    const [delta, won, userId] = params;
    const u = users.get(userId);
    u.total_score += delta;
    if (won) {
      u.current_streak += 1;
      u.best_streak = Math.max(u.best_streak, u.current_streak);
    } else {
      u.current_streak = 0;
    }
    return { rowCount: 1, rows: [{ total_score: u.total_score, best_streak: u.best_streak, current_streak: u.current_streak }] };
  }
  if (/FROM users u/i.test(text)) {
    const sorted = Array.from(users.values()).sort((a, b) => b.total_score - a.total_score || a.username.localeCompare(b.username)).slice(0, 10);
    return { rows: sorted.map((u) => ({ username: u.username, total_score: u.total_score, last_played_at: null })), rowCount: sorted.length };
  }
  throw new Error('Unhandled mock query: ' + text);
};

const wordStore = require('../src/wordStore');
const { router: sessionRouter } = require('../src/routes/session');
const roundRouter = require('../src/routes/round');
const leaderboardRouter = require('../src/routes/leaderboard');

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api', sessionRouter);
  app.use('/api', roundRouter);
  app.use('/api', leaderboardRouter);
  return app;
}

function listen(app) {
  return new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
}

function request(server, method, path, body, cookie) {
  return new Promise((resolve, reject) => {
    const port = server.address().port;
    const data = body ? Buffer.from(JSON.stringify(body)) : null;
    const headers = { 'content-type': 'application/json' };
    if (data) headers['content-length'] = data.length;
    if (cookie) headers.cookie = cookie;
    const req = http.request({ hostname: '127.0.0.1', port, path, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks).toString('utf8');
        let parsed = null;
        try { parsed = buf ? JSON.parse(buf) : null; } catch {}
        resolve({ status: res.statusCode, body: parsed, headers: res.headers, cookies: res.headers['set-cookie'] || [] });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

function extractCookie(setCookies) {
  for (const sc of setCookies) {
    const m = sc.match(/^(dw_session=[^;]+)/);
    if (m) return m[1];
  }
  return null;
}

test('full round flow: session → word → guess (win) → round persists & scores', async (t) => {
  const server = await listen(buildApp());
  t.after(() => new Promise((r) => server.close(r)));

  // 1. Create session.
  const sess = await request(server, 'POST', '/api/session', { username: 'demo' });
  assert.equal(sess.status, 201);
  const cookie = extractCookie(sess.cookies);
  assert.ok(cookie, 'cookie expected');

  // 2. Start a round and find out the answer via the in-memory store.
  const w = await request(server, 'GET', '/api/word', null, cookie);
  assert.equal(w.status, 200);
  const wordId = w.body.word_id;
  assert.equal(w.body.length, 5);
  const answer = wordStore.lookup(wordId);
  assert.match(answer, /^[A-Z]{5}$/);

  // 3. Submit one guess equal to the answer.
  const g = await request(server, 'POST', '/api/guess', { word_id: wordId, guess: answer }, cookie);
  assert.equal(g.status, 200);
  assert.equal(g.body.won, true);
  assert.deepEqual(g.body.result, ['correct','correct','correct','correct','correct']);

  // 4. Finalize round.
  const r = await request(server, 'POST', '/api/round', {
    word_id: wordId,
    guesses: [answer],
    hints_used: 0,
    won: true,
  }, cookie);
  assert.equal(r.status, 200);
  assert.equal(r.body.round_score, 60);
  assert.equal(r.body.total_score, 60);
  assert.equal(r.body.current_streak, 1);
  assert.equal(r.body.best_streak, 1);

  // 5. Leaderboard reflects it.
  const lb = await request(server, 'GET', '/api/leaderboard');
  assert.equal(lb.status, 200);
  assert.ok(Array.isArray(lb.body));
  const me = lb.body.find((e) => e.username === 'demo');
  assert.ok(me, 'demo should be on leaderboard');
  assert.equal(me.total_score, 60);
});

test('round flow: loss resets streak, awards 0', async (t) => {
  const server = await listen(buildApp());
  t.after(() => new Promise((r) => server.close(r)));

  const sess = await request(server, 'POST', '/api/session', { username: 'lose1' });
  const cookie = extractCookie(sess.cookies);
  const w = await request(server, 'GET', '/api/word', null, cookie);
  const wordId = w.body.word_id;
  // Submit 6 wrong guesses (any 5-letter string that isn't the answer).
  const wrong = (wordStore.lookup(wordId) === 'AAAAA') ? 'BBBBB' : 'AAAAA';
  const r = await request(server, 'POST', '/api/round', {
    word_id: wordId,
    guesses: [wrong, wrong, wrong, wrong, wrong, wrong],
    hints_used: 0,
    won: false,
  }, cookie);
  assert.equal(r.status, 200);
  assert.equal(r.body.round_score, 0);
  assert.equal(r.body.current_streak, 0);
});

test('hint: returns an unrevealed position', async (t) => {
  const server = await listen(buildApp());
  t.after(() => new Promise((r) => server.close(r)));

  const sess = await request(server, 'POST', '/api/session', { username: 'hint1' });
  const cookie = extractCookie(sess.cookies);
  const w = await request(server, 'GET', '/api/word', null, cookie);
  const wordId = w.body.word_id;
  const answer = wordStore.lookup(wordId);
  const h = await request(server, 'POST', '/api/hint', { word_id: wordId, revealed_positions: [0, 1] }, cookie);
  assert.equal(h.status, 200);
  assert.ok(h.body.position >= 2 && h.body.position <= 4, 'hint position should not be revealed');
  assert.equal(h.body.letter, answer[h.body.position]);
});

test('round rejects when last guess does not match answer but won=true', async (t) => {
  const server = await listen(buildApp());
  t.after(() => new Promise((r) => server.close(r)));

  const sess = await request(server, 'POST', '/api/session', { username: 'cheat1' });
  const cookie = extractCookie(sess.cookies);
  const w = await request(server, 'GET', '/api/word', null, cookie);
  const wordId = w.body.word_id;
  const answer = wordStore.lookup(wordId);
  const wrong = answer === 'AAAAA' ? 'BBBBB' : 'AAAAA';
  const r = await request(server, 'POST', '/api/round', {
    word_id: wordId,
    guesses: [wrong],
    hints_used: 0,
    won: true,
  }, cookie);
  assert.equal(r.status, 400);
});

test('word_id is consumed after /api/round — replay returns 410', async (t) => {
  const server = await listen(buildApp());
  t.after(() => new Promise((r) => server.close(r)));

  const sess = await request(server, 'POST', '/api/session', { username: 'replay' });
  const cookie = extractCookie(sess.cookies);
  const w = await request(server, 'GET', '/api/word', null, cookie);
  const wordId = w.body.word_id;
  const answer = wordStore.lookup(wordId);
  await request(server, 'POST', '/api/round', { word_id: wordId, guesses: [answer], hints_used: 0, won: true }, cookie);
  const r2 = await request(server, 'POST', '/api/round', { word_id: wordId, guesses: [answer], hints_used: 0, won: true }, cookie);
  assert.equal(r2.status, 410);
});

test('endpoints requiring auth reject when no cookie', async (t) => {
  const server = await listen(buildApp());
  t.after(() => new Promise((r) => server.close(r)));

  const g = await request(server, 'POST', '/api/guess', { word_id: 'x', guess: 'CACHE' });
  assert.equal(g.status, 401);
  const r = await request(server, 'POST', '/api/round', { word_id: 'x', guesses: ['CACHE'], hints_used: 0, won: false });
  assert.equal(r.status, 401);
});
