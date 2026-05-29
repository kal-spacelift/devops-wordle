const db = require('./db');

const COOKIE_NAME = 'dw_session';

const COOKIE_OPTS = {
  httpOnly: true,
  sameSite: 'lax',
  path: '/',
  maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
};

async function requireUser(req, res, next) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) return res.status(401).json({ error: 'No session' });
  try {
    const r = await db.query(
      `SELECT id, username, total_score, best_streak, current_streak
       FROM users WHERE session_token = $1`,
      [token]
    );
    if (r.rowCount === 0) return res.status(401).json({ error: 'Invalid session' });
    req.user = r.rows[0];
    next();
  } catch (e) {
    next(e);
  }
}

module.exports = { requireUser, COOKIE_NAME, COOKIE_OPTS };
