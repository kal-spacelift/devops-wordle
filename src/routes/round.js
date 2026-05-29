const express = require('express');
const db = require('../db');
const { requireUser } = require('../auth');
const wordStore = require('../wordStore');
const { scoreRound, colorGuess } = require('../scoring');

const router = express.Router();
const GUESS_RE = /^[A-Za-z]{5}$/;

router.get('/word', (_req, res) => {
  const { word_id } = wordStore.issue();
  res.json({ word_id, length: 5 });
});

router.post('/guess', requireUser, (req, res) => {
  const { word_id, guess } = req.body || {};
  if (!word_id || typeof guess !== 'string' || !GUESS_RE.test(guess)) {
    return res.status(400).json({ error: 'Invalid guess' });
  }
  const answer = wordStore.lookup(word_id);
  if (!answer) return res.status(410).json({ error: 'Word expired or not found' });
  const upper = guess.toUpperCase();
  const result = colorGuess(upper, answer);
  res.json({ result, won: upper === answer });
});

router.post('/hint', requireUser, (req, res) => {
  const { word_id, revealed_positions } = req.body || {};
  if (!word_id) return res.status(400).json({ error: 'word_id required' });
  const answer = wordStore.lookup(word_id);
  if (!answer) return res.status(410).json({ error: 'Word expired or not found' });
  const revealed = new Set(Array.isArray(revealed_positions) ? revealed_positions : []);
  const candidates = [];
  for (let i = 0; i < 5; i++) if (!revealed.has(i)) candidates.push(i);
  if (candidates.length === 0) {
    return res.status(409).json({ error: 'Nothing left to reveal' });
  }
  const pos = candidates[Math.floor(Math.random() * candidates.length)];
  res.json({ position: pos, letter: answer[pos] });
});

router.post('/round', requireUser, async (req, res, next) => {
  try {
    const { word_id, guesses, hints_used, won } = req.body || {};
    if (!word_id || !Array.isArray(guesses) || guesses.length === 0 || guesses.length > 6) {
      return res.status(400).json({ error: 'Invalid round payload' });
    }
    if (!guesses.every((g) => typeof g === 'string' && GUESS_RE.test(g))) {
      return res.status(400).json({ error: 'Invalid guess format' });
    }
    const hintsUsedInt = Math.max(0, Math.min(parseInt(hints_used, 10) || 0, 1));
    const wonBool = won === true;

    const answer = wordStore.consume(word_id);
    if (!answer) return res.status(410).json({ error: 'Word expired or not found' });

    const lastGuess = guesses[guesses.length - 1].toUpperCase();
    let actualWon = false;
    if (wonBool) {
      if (lastGuess !== answer) {
        return res.status(400).json({ error: 'Last guess does not match answer' });
      }
      actualWon = true;
    }

    const roundScore = scoreRound({
      won: actualWon,
      guessesCount: guesses.length,
      hintsUsed: hintsUsedInt,
    });

    const userId = req.user.id;

    await db.query('BEGIN');
    try {
      await db.query(
        `INSERT INTO rounds (user_id, word, guesses, hints_used, won, round_score)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [userId, answer, guesses.length, hintsUsedInt, actualWon, roundScore]
      );
      const update = await db.query(
        `UPDATE users SET
           total_score    = total_score + $1,
           current_streak = CASE WHEN $2 THEN current_streak + 1 ELSE 0 END,
           best_streak    = CASE WHEN $2 THEN GREATEST(best_streak, current_streak + 1) ELSE best_streak END
         WHERE id = $3
         RETURNING total_score, best_streak, current_streak`,
        [roundScore, actualWon, userId]
      );
      await db.query('COMMIT');
      const u = update.rows[0];
      res.json({
        round_score: roundScore,
        total_score: u.total_score,
        current_streak: u.current_streak,
        best_streak: u.best_streak,
        answer,
      });
    } catch (e) {
      await db.query('ROLLBACK');
      throw e;
    }
  } catch (e) {
    next(e);
  }
});

module.exports = router;
