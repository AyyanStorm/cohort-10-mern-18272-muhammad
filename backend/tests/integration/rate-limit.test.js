import { expect } from 'chai';
import express from 'express';
import request from 'supertest';

import app from '../../src/app.js';
import env from '../../src/config/env.js';
import { createAuthRateLimiter } from '../../src/middlewares/rateLimit.js';

// A tiny app that mirrors how the real one is configured: same trust-proxy
// setting, same limiter factory, a handler that echoes the resolved client IP.
function buildProxiedApp(limit = 2) {
  const mini = express();
  mini.set('trust proxy', env.trustProxyHops);
  mini.post(
    '/login',
    createAuthRateLimiter({ limit, skip: () => false }),
    (req, res) => res.json({ ip: req.ip }),
  );
  return mini;
}

describe('rate limiting behind a reverse proxy', function () {
  it('configures trust proxy from TRUST_PROXY_HOPS', function () {
    expect(app.get('trust proxy')).to.equal(env.trustProxyHops);
  });

  it('counts each X-Forwarded-For client separately', async function () {
    const mini = buildProxiedApp(2);
    const hit = (ip) => request(mini).post('/login').set('X-Forwarded-For', ip);

    const first = await hit('203.0.113.10');
    const second = await hit('203.0.113.10');
    const third = await hit('203.0.113.10');
    const otherClient = await hit('203.0.113.20');

    expect(first.status).to.equal(200);
    expect(first.body.ip).to.equal('203.0.113.10');
    expect(second.status).to.equal(200);
    expect(third.status).to.equal(429);
    expect(third.body.error.code).to.equal('RATE_LIMITED');
    // A different client behind the same proxy is not blocked by the first one.
    expect(otherClient.status).to.equal(200);
    expect(otherClient.body.ip).to.equal('203.0.113.20');
  });

  it('ignores a forged X-Forwarded-For beyond the trusted hop', async function () {
    const mini = buildProxiedApp(1);
    // With one trusted hop, the right-most address is the real peer; a client
    // prepending a fake address must not get a fresh bucket.
    const spoofed = await request(mini)
      .post('/login')
      .set('X-Forwarded-For', '198.51.100.99, 203.0.113.30');
    const second = await request(mini)
      .post('/login')
      .set('X-Forwarded-For', '198.51.100.100, 203.0.113.30');

    expect(spoofed.status).to.equal(200);
    expect(spoofed.body.ip).to.equal('203.0.113.30');
    expect(second.status).to.equal(429);
  });

  it('falls back to the socket address when no forwarded header is sent', async function () {
    const mini = buildProxiedApp(1);
    const first = await request(mini).post('/login');
    const second = await request(mini).post('/login');

    expect(first.status).to.equal(200);
    expect(second.status).to.equal(429);
  });
});
