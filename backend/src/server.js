import app from './app.js';
import { closePool, waitForDatabase } from './db.js';

const PORT = Number(process.env.PORT || 5000);

async function start() {
  try {
    await waitForDatabase();
    console.log('[db] connection ready');
  } catch (error) {
    console.error('[db] unreachable after retries, exiting', error.message);
    process.exit(1);
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[server] listening on :${PORT}`);
  });

  const shutdown = (signal) => {
    console.log(`[server] ${signal} received, shutting down`);
    server.close(async () => {
      await closePool().catch(() => {});
      process.exit(0);
    });
    // Force-exit if connections refuse to drain.
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start();
