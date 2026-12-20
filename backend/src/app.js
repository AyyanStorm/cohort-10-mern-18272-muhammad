import crypto from 'node:crypto';

import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';

import { pingDatabase } from './config/db.js';
import env from './config/env.js';
import { logger } from './config/logger.js';
import { errorHandler, notFound } from './middlewares/errorHandler.js';
import maintenanceMiddleware from './middlewares/maintenance.js';
import apiRoutes from './routes/index.js';

function socketOrigin() {
  const raw = process.env.VITE_SOCKET_URL || env.clientUrl;
  try {
    return new URL(raw).origin;
  } catch {
    return "'self'";
  }
}

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  // Express only reads X-Forwarded-For when trust proxy is set. Without it every
  // request looks like it came from nginx, so rate limiting (and req.ip) buckets
  // the whole world under one address.
  app.set('trust proxy', env.trustProxyHops);
  // The policy is served with API responses; the SPA itself is served by nginx,
  // so a page-level CSP belongs there. connect-src allows the socket origin
  // (VITE_SOCKET_URL when set, otherwise the configured client URL).
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          'default-src': ["'self'"],
          'script-src': ["'self'"],
          'connect-src': ["'self'", socketOrigin()],
          'img-src': ["'self'", 'data:'],
          'style-src': ["'self'"],
          'object-src': ["'none'"],
          'base-uri': ["'self'"],
          'frame-ancestors': ["'none'"],
        },
      },
    }),
  );
  app.use(cookieParser());
  // The browser only attaches the auth cookie to a cross-origin XHR when the
  // response allows credentials; same-origin calls through nginx are unaffected.
  app.use(cors({ origin: env.clientUrl, credentials: true, exposedHeaders: ['x-request-id'] }));
  app.use(express.json({ limit: '2mb' }));

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const requestId = req.headers['x-request-id'] || crypto.randomUUID();
        res.setHeader('x-request-id', requestId);
        return requestId;
      },
      customLogLevel: (req, res, error) => {
        if (error || res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
      },
      serializers: {
        req: (req) => ({ id: req.id, method: req.method, url: req.url }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
      quietReqLogger: true,
    }),
  );

  app.get('/health', async (req, res) => {
    try {
      await pingDatabase();
      res.json({
        success: true,
        data: { status: 'ok', database: 'up', uptime: Number(process.uptime().toFixed(1)) },
      });
    } catch {
      res.status(503).json({
        success: false,
        error: { code: 'DB_UNAVAILABLE', message: 'Database unavailable' },
      });
    }
  });

  app.use(maintenanceMiddleware);
  app.use('/api', apiRoutes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}

const app = createApp();

export default app;
