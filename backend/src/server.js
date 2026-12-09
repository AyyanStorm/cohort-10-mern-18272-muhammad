import app from './app.js';

const PORT = Number(process.env.PORT || 5000);

const server = app.listen(PORT, '0.0.0.0', () => {
  process.stdout.write(`[server] listening on :${PORT}\n`);
});

const shutdown = (signal) => {
  process.stdout.write(`[server] ${signal} received, shutting down\n`);
  server.close(() => process.exit(0));
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
