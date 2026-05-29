const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');

const db = require('./db');
const { router: sessionRouter } = require('./routes/session');
const roundRouter = require('./routes/round');
const leaderboardRouter = require('./routes/leaderboard');

const PORT = parseInt(process.env.PORT, 10) || 3000;

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));
  app.use(cookieParser());

  app.use('/api', sessionRouter);
  app.use('/api', roundRouter);
  app.use('/api', leaderboardRouter);

  app.get('/healthz', async (_req, res) => {
    try {
      await db.ping();
      res.status(200).json({ ok: true });
    } catch (e) {
      res.status(503).json({ ok: false, error: e.message });
    }
  });

  app.use(express.static(path.join(__dirname, '..', 'public'), {
    extensions: ['html'],
    fallthrough: true,
  }));

  app.use((err, _req, res, _next) => {
    console.error('[server] error:', err);
    res.status(500).json({ error: 'Internal error' });
  });

  return app;
}

async function start() {
  await db.waitForDb();
  const created = await db.initSchema();
  if (created) console.log('[db] schema initialized');
  const app = createApp();
  app.listen(PORT, () => {
    console.log(`[server] listening on :${PORT}`);
  });
}

if (require.main === module) {
  start().catch((e) => {
    console.error('[server] fatal:', e);
    process.exit(1);
  });
}

module.exports = { createApp, start };
