const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const { isProfane } = require('../profanity');
const { COOKIE_NAME, COOKIE_OPTS } = require('../auth');

const router = express.Router();
const USERNAME_RE = /^[a-zA-Z0-9_-]+$/;

function validateUsername(raw) {
  if (typeof raw !== 'string') return 'Username required';
  const name = raw.trim();
  if (name.length < 2) return 'At least 2 characters';
  if (name.length > 6) return '6 characters max';
  if (!USERNAME_RE.test(name)) return 'Letters, numbers, _ or - only';
  if (isProfane(name)) return 'Pick a different name';
  return null;
}

router.post('/session', async (req, res, next) => {
  try {
    const { username } = req.body || {};
    const err = validateUsername(username);
    if (err) return res.status(400).json({ error: err });

    const name = username.trim();

    const existing = await db.query(
      `SELECT id, username, session_token, total_score, best_streak, current_streak
       FROM users WHERE username = $1`,
      [name]
    );

    let user;
    let status;
    if (existing.rowCount > 0) {
      user = existing.rows[0];
      status = 200;
    } else {
      const token = crypto.randomUUID();
      const inserted = await db.query(
        `INSERT INTO users (username, session_token)
         VALUES ($1, $2)
         RETURNING id, username, session_token, total_score, best_streak, current_streak`,
        [name, token]
      );
      user = inserted.rows[0];
      status = 201;
    }

    res.cookie(COOKIE_NAME, user.session_token, COOKIE_OPTS);
    res.status(status).json({
      username: user.username,
      total_score: user.total_score,
      best_streak: user.best_streak,
      current_streak: user.current_streak,
    });
  } catch (e) {
    next(e);
  }
});

module.exports = { router, validateUsername };
