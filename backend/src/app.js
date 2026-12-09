import cors from 'cors';
import express from 'express';

import { pool } from './db.js';
import itemsRouter from './routes/items.js';

const app = express();

app.disable('x-powered-by');
app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json({ limit: '100kb' }));

// Lightweight request log so container logs are useful out of the box.
app.use((req, res, next) => {
  const startedAt = Date.now();
  res.on('finish', () => {
    const ms = Date.now() - startedAt;
    console.log(`[http] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${ms}ms)`);
  });
  next();
});

app.get('/api/health', async (req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT 1 AS ok');
    res.json({
      status: 'ok',
      database: rows[0]?.ok === 1 ? 'up' : 'unknown',
      uptime: Number(process.uptime().toFixed(1)),
    });
  } catch (error) {
    next(error);
  }
});

app.use('/api/items', itemsRouter);

app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Express 5 forwards rejected async handlers here automatically.
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  console.error('[error]', error);
  res.status(error.status || 500).json({ error: error.publicMessage || 'Internal server error' });
});

export default app;
