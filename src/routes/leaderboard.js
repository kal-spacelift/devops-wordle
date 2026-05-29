const express = require('express');
const db = require('../db');

const router = express.Router();

router.get('/leaderboard', async (_req, res, next) => {
  try {
    const r = await db.query(
      `SELECT u.username, u.total_score,
              (SELECT MAX(played_at) FROM rounds WHERE user_id = u.id) AS last_played_at
       FROM users u
       ORDER BY u.total_score DESC, u.username ASC
       LIMIT 10`
    );
    res.json(r.rows);
  } catch (e) {
    next(e);
  }
});

module.exports = router;
