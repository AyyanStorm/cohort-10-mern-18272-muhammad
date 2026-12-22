import http from 'node:http';

import app from './app.js';
import { closeDatabase, pingDatabase } from './config/db.js';
import env from './config/env.js';
import { logger } from './config/logger.js';
import { PURGE_INTERVAL_MS, purgeExpiredTokens } from './jobs/purgeExpiredTokens.js';
import { registerNotificationHandlers } from './jobs/notificationEmailJob.js';
import { registerAiHandler } from './services/aiSuggestions.js';
import { startWorker, stopWorker } from './services/jobQueue.js';
import { startReminderWorker, stopReminderWorker } from './services/reminderScheduler.js';
import automationService from './services/automationService.js';
import { initSockets } from './sockets/index.js';

const server = http.createServer(app);
const io = initSockets(server);

let shuttingDown = false;
let purgeTimer = null;

async function runTokenPurge() {
  try {
    await purgeExpiredTokens();
  } catch (error) {
    logger.error({ err: error }, 'token purge failed');
  }
}

function startTokenPurge() {
  // Run once on boot, then hourly. The advisory lock inside the job keeps this
  // to one instance when more than one backend is running.
  runTokenPurge();
  purgeTimer = setInterval(runTokenPurge, PURGE_INTERVAL_MS);
}

async function shutdown(signal, exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'shutting down');

  if (purgeTimer) {
    clearInterval(purgeTimer);
    purgeTimer = null;
  }

  // Stop claiming jobs first so no new work starts while the pool is closing.
  await stopReminderWorker().catch((error) =>
    logger.error({ err: error }, 'reminder worker stop failed'),
  );
  await stopWorker().catch((error) => logger.error({ err: error }, 'job worker stop failed'));
  automationService.stopWorker();

  io.close();
  server.close(async () => {
    await closeDatabase().catch((error) => logger.error({ err: error }, 'db close failed'));
    process.exit(exitCode);
  });

  setTimeout(() => process.exit(exitCode === 0 ? 1 : exitCode), 10_000).unref();
}

async function start() {
  try {
    await pingDatabase();
    logger.info('database connection established');
  } catch (error) {
    logger.fatal({ err: error }, 'database unreachable at startup');
    process.exit(1);
  }

  server.listen(env.port, '0.0.0.0', () => {
    logger.info({ port: env.port, env: env.nodeEnv }, 'server listening');
    registerAiHandler();
    registerNotificationHandlers();
    startWorker();
    startReminderWorker();
    automationService.startWorker();
    startTokenPurge();
  });
}

process.on('unhandledRejection', (reason) => {
  logger.fatal({ err: reason }, 'unhandled promise rejection');
  shutdown('unhandledRejection', 1);
});

process.on('uncaughtException', (error) => {
  logger.fatal({ err: error }, 'uncaught exception');
  shutdown('uncaughtException', 1);
});

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start();
