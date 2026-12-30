import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import sessionRepository from '../../src/repositories/sessionRepository.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

const PASSWORD = 'password123';

function parseCookie(setCookie = [], name = 'token') {
  const prefix = `${name}=`;
  const raw = setCookie.find((value) => value.startsWith(prefix));
  if (!raw) return null;
  const [pair] = raw.split(';');
  return pair.slice(prefix.length);
}

let counter = 0;
function nextUser() {
  counter += 1;
  return {
    name: 'Refresh Session User',
    email: `refresh-session-${Date.now()}-${counter}@example.com`,
    password: PASSWORD,
  };
}

async function signup() {
  const response = await request(app).post('/api/auth/signup').send(nextUser());
  expect(response.status).to.equal(201);
  return {
    user: response.body.data.user,
    accessToken: parseCookie(response.headers['set-cookie'], 'token'),
    refreshToken: parseCookie(response.headers['set-cookie'], 'refresh_token'),
  };
}

describe('access + refresh session flow', function () {
  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
  });

  it('exchanges a valid refresh cookie for fresh one-week access and refresh tokens', async function () {
    const { user, accessToken, refreshToken } = await signup();
    expect(accessToken).to.be.a('string');
    expect(refreshToken).to.be.a('string');
    expect(await sessionRepository.countActiveForUser(user.id)).to.equal(1);

    const refreshed = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', `refresh_token=${refreshToken}`);
    expect(refreshed.status).to.equal(200);

    const nextAccess = parseCookie(refreshed.headers['set-cookie'], 'token');
    const nextRefresh = parseCookie(refreshed.headers['set-cookie'], 'refresh_token');
    expect(nextAccess).to.be.a('string').and.not.equal(accessToken);
    expect(nextRefresh).to.be.a('string').and.not.equal(refreshToken);
    expect(refreshed.body.data).to.not.have.property('refreshToken');
    expect(refreshed.body.data.token).to.equal(nextAccess);

    const oldAccess = await request(app)
      .get('/api/users/me')
      .set('Cookie', `token=${accessToken}`);
    expect(oldAccess.status).to.equal(401);

    const reusedRefresh = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', `refresh_token=${refreshToken}`);
    expect(reusedRefresh.status).to.equal(401);

    const newMe = await request(app)
      .get('/api/users/me')
      .set('Cookie', `token=${nextAccess}`);
    expect(newMe.status).to.equal(200);
    expect(newMe.body.data.user.email).to.equal(user.email);
    expect(await sessionRepository.countActiveForUser(user.id)).to.equal(1);
  });

  it('rotates only one concurrent refresh for the same refresh token', async function () {
    const { user, refreshToken } = await signup();

    const responses = await Promise.all([
      request(app).post('/api/auth/refresh').set('Cookie', `refresh_token=${refreshToken}`),
      request(app).post('/api/auth/refresh').set('Cookie', `refresh_token=${refreshToken}`),
    ]);

    expect(responses.map((response) => response.status).sort()).to.deep.equal([200, 401]);
    expect(await sessionRepository.countActiveForUser(user.id)).to.equal(1);
  });

  it('rejects refresh without a cookie or with an access token in the refresh slot', async function () {
    const { accessToken } = await signup();

    const missing = await request(app).post('/api/auth/refresh');
    expect(missing.status).to.equal(401);

    const wrongType = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', `refresh_token=${accessToken}`);
    expect(wrongType.status).to.equal(401);
  });

  it('revokes the refresh token when the session logs out', async function () {
    const agent = request.agent(app);
    const signupResponse = await agent.post('/api/auth/signup').send(nextUser());
    expect(signupResponse.status).to.equal(201);
    const refreshToken = parseCookie(signupResponse.headers['set-cookie'], 'refresh_token');
    const accessToken = parseCookie(signupResponse.headers['set-cookie'], 'token');

    const logout = await agent.post('/api/auth/logout');
    expect(logout.status).to.equal(200);

    const refreshed = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', `refresh_token=${refreshToken}`);
    expect(refreshed.status).to.equal(401);

    const me = await request(app).get('/api/users/me').set('Cookie', `token=${accessToken}`);
    expect(me.status).to.equal(401);
  });

  it('keeps the user signed in through a refresh after the old token is rejected', async function () {
    const { user, accessToken, refreshToken } = await signup();

    const refreshed = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', `refresh_token=${refreshToken}`);
    expect(refreshed.status).to.equal(200);
    const nextAccess = parseCookie(refreshed.headers['set-cookie'], 'token');

    const oldAccess = await request(app).get('/api/users/me').set('Cookie', `token=${accessToken}`);
    expect(oldAccess.status).to.equal(401);

    const me = await request(app).get('/api/users/me').set('Cookie', `token=${nextAccess}`);
    expect(me.status).to.equal(200);
    expect(me.body.data.user.email).to.equal(user.email);
    expect(await sessionRepository.countActiveForUser(user.id)).to.equal(1);
  });

  it('invalidates the old refresh token after a password change and issues a new pair', async function () {
    const agent = request.agent(app);
    const signupResponse = await agent.post('/api/auth/signup').send(nextUser());
    expect(signupResponse.status).to.equal(201);
    const oldRefresh = parseCookie(signupResponse.headers['set-cookie'], 'refresh_token');

    const changed = await agent
      .patch('/api/users/me')
      .send({ currentPassword: PASSWORD, newPassword: 'new-password-123' });
    expect(changed.status).to.equal(200);
    const newRefresh = parseCookie(changed.headers['set-cookie'], 'refresh_token');
    const newAccess = parseCookie(changed.headers['set-cookie'], 'token');
    expect(newRefresh).to.be.a('string').and.not.equal(oldRefresh);
    expect(newAccess).to.be.a('string');

    const oldRefreshAttempt = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', `refresh_token=${oldRefresh}`);
    expect(oldRefreshAttempt.status).to.equal(401);

    const newRefreshAttempt = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', `refresh_token=${newRefresh}`);
    expect(newRefreshAttempt.status).to.equal(200);
  });
});
