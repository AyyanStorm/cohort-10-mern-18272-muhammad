import pino from 'pino';

import env from './env.js';

const redactPaths = [
  'req.headers.authorization',
  'req.headers.cookie',
  'password',
  '*.password',
  'passwordHash',
  '*.passwordHash',
  'token',
  '*.token',
  'apiKey',
  '*.apiKey',
  'providerApiKey',
  '*.providerApiKey',
  'accessToken',
  '*.accessToken',
];

const usePrettyTransport = !env.isProduction && !env.isTest;

export const logger = pino({
  level: env.logLevel,
  base: { service: 'notes-api', env: env.nodeEnv },
  redact: { paths: redactPaths, censor: '[REDACTED]' },
  transport: usePrettyTransport
    ? {
        target: 'pino-pretty',
        options: { colorize: true, translateTime: 'SYS:HH:MM:ss.l', ignore: 'pid,hostname' },
      }
    : undefined,
});

export default logger;
