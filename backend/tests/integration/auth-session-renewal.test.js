import { expect } from 'chai';
import jwt from 'jsonwebtoken';
import request from 'supertest';

import app from '../../src/app.js';
import { db } from '../../src/config/db.js';
import env from '../../src/config/env.js';
import sessionRepository from '../../src/repositories/sessionRepository.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

const PASSWORD = 'password123';

function parseCookie(setCookie = []) {
  const raw = setCookie.find((value) => value.startsWith('token='));
  if (!raw) return null;
  const [pair, ...attributes] = raw.split(';').map((part) => part.trim());
  return { value: pair.slice('token='.length), attributes };
}

let counter = 0;
function nextUser() {
  counter += 1;
  return {
    name: 'Session Renewal User',
    email: `session-renewal-${Date.now()}-${counter}@example.com`,
    password: PASSWORD,
  };
}

function signTestToken(user, { jti, iat, exp }) {
  return jwt.sign(
    { sub: String(user.id), email: user.email, jti, ver: 0, iat, exp },
    env.jwt.secret,
    { issuer: 'notes-api' },
  );
}

async function createUser() {
  const response = await request(app).post('/api/auth/signup').send(nextUser());
  expect(response.status).to.equal(201);
  return response.body.data.user;
}

describe('long-lived session renewal', function () {
  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
  });

  it('does not replace the cookie for a fresh session', async function () {
    const agent = request.agent(app);
    const signup = await agent.post('/api/auth/signup').send(nextUser());
    expect(signup.status).to.equal(201);

    const me = await agent.get('/api/users/me');
    expect(me.status).to.equal(200);
    expect(parseCookie(me.headers['set-cookie'])).to.equal(null);
  });

  it('rotates a cookie session after half its lifetime and keeps one active session', async function () {
    const user = await createUser();
    await db('user_sessions').where({ user_id: user.id }).del();
    const now = Math.floor(Date.now() / 1000);
    const oldJti = `old-${Date.now()}`;
    const oldExp = now + 3600;
    await sessionRepository.create({ userId: user.id, jti: oldJti, expiresAt: new Date(oldExp * 1000) });
    const oldToken = signTestToken(user, { jti: oldJti, iat: now - 3 * 3600, exp: oldExp });

    const me = await request(app).get('/api/users/me').set('Cookie', `token=${oldToken}`);
    expect(me.status).to.equal(200);
    const rotated = parseCookie(me.headers['set-cookie']);
    expect(rotated, 'expected a replacement cookie').to.not.equal(null);
    expect(rotated.value).to.not.equal(oldToken);

    const oldAgain = await request(app).get('/api/users/me').set('Cookie', `token=${oldToken}`);
    expect(oldAgain.status).to.equal(401);

    const newMe = await request(app).get('/api/users/me').set('Cookie', `token=${rotated.value}`);
    expect(newMe.status).to.equal(200);
    expect(await sessionRepository.countActiveForUser(user.id)).to.equal(1);
  });

  it('allows only one caller to rotate the same old session', async function () {
    const user = await createUser();
    await db('user_sessions').where({ user_id: user.id }).del();
    const now = Math.floor(Date.now() / 1000);
    const oldJti = `rotate-old-${Date.now()}`;
    const oldExpiresAt = new Date((now + 3600) * 1000);
    const newExpiresAt = new Date((now + 7200) * 1000);
    await sessionRepository.create({ userId: user.id, jti: oldJti, expiresAt: oldExpiresAt });

    const first = await sessionRepository.rotate({
      userId: user.id,
      oldJti,
      oldExpiresAt,
      newJti: `rotate-new-a-${Date.now()}`,
      newExpiresAt,
    });
    const second = await sessionRepository.rotate({
      userId: user.id,
      oldJti,
      oldExpiresAt,
      newJti: `rotate-new-b-${Date.now()}`,
      newExpiresAt,
    });

    expect(first).to.equal(true);
    expect(second).to.equal(false);
    expect(await sessionRepository.countActiveForUser(user.id)).to.equal(1);
  });

  it('does not rotate or revoke a near-expiry bearer token', async function () {
    const user = await createUser();
    const now = Math.floor(Date.now() / 1000);
    const token = signTestToken(user, {
      jti: `bearer-${Date.now()}`,
      iat: now - 3 * 3600,
      exp: now + 3600,
    });

    const first = await request(app).get('/api/users/me').set('Authorization', `Bearer ${token}`);
    expect(first.status).to.equal(200);
    expect(parseCookie(first.headers['set-cookie'])).to.equal(null);

    const second = await request(app).get('/api/users/me').set('Authorization', `Bearer ${token}`);
    expect(second.status).to.equal(200);
  });

  it('keeps a cookie request working when rotation cannot find the session row', async function () {
    const user = await createUser();
    await db('user_sessions').where({ user_id: user.id }).del();
    const now = Math.floor(Date.now() / 1000);
    const token = signTestToken(user, {
      jti: `missing-session-${Date.now()}`,
      iat: now - 3 * 3600,
      exp: now + 3600,
    });

    const first = await request(app).get('/api/users/me').set('Cookie', `token=${token}`);
    expect(first.status).to.equal(200);
    expect(parseCookie(first.headers['set-cookie'])).to.equal(null);

    const second = await request(app).get('/api/users/me').set('Cookie', `token=${token}`);
    expect(second.status).to.equal(200);
  });
});
