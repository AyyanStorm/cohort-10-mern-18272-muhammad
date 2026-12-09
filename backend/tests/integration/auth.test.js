import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

const VALID_USER = {
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  password: 'password123',
};

async function signup(overrides = {}) {
  return request(app)
    .post('/api/auth/signup')
    .send({ ...VALID_USER, ...overrides });
}

async function login(overrides = {}) {
  return request(app)
    .post('/api/auth/login')
    .send({ email: VALID_USER.email, password: VALID_USER.password, ...overrides });
}

describe('auth API', function () {
  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
  });

  it('runs the full signup → login → profile → logout flow', async function () {
    const signupResponse = await signup();
    expect(signupResponse.status).to.equal(201);
    expect(signupResponse.body.data.user.email).to.equal(VALID_USER.email);
    expect(signupResponse.body.data.user).to.not.have.property('password_hash');

    const loginResponse = await login();
    expect(loginResponse.status).to.equal(200);
    const { token } = loginResponse.body.data;
    expect(token).to.be.a('string');

    const profileResponse = await request(app)
      .get('/api/users/me')
      .set('Authorization', `Bearer ${token}`);
    expect(profileResponse.status).to.equal(200);
    expect(profileResponse.body.data.user.id).to.equal(signupResponse.body.data.user.id);

    const logoutResponse = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token}`);
    expect(logoutResponse.status).to.equal(200);

    const afterLogout = await request(app)
      .get('/api/users/me')
      .set('Authorization', `Bearer ${token}`);
    expect(afterLogout.status).to.equal(401);
    expect(afterLogout.body.error.code).to.equal('TOKEN_REVOKED');
  });

  it('rejects a duplicate email with 409', async function () {
    await signup();
    const second = await signup();

    expect(second.status).to.equal(409);
    expect(second.body.error.code).to.equal('EMAIL_IN_USE');
  });

  it('rejects invalid signup payloads with 400', async function () {
    const response = await signup({ email: 'not-an-email', password: 'short' });

    expect(response.status).to.equal(400);
    expect(response.body.error.code).to.equal('VALIDATION_ERROR');
  });

  it('rejects wrong credentials with 401', async function () {
    await signup();
    const response = await login({ password: 'wrong-password' });

    expect(response.status).to.equal(401);
    expect(response.body.error.code).to.equal('INVALID_CREDENTIALS');
  });

  it('requires a token for protected routes', async function () {
    const response = await request(app).get('/api/users/me');

    expect(response.status).to.equal(401);
    expect(response.body.error.code).to.equal('UNAUTHENTICATED');
  });

  it('rejects a malformed token', async function () {
    const response = await request(app)
      .get('/api/users/me')
      .set('Authorization', 'Bearer not-a-real-token');

    expect(response.status).to.equal(401);
    expect(response.body.error.code).to.equal('INVALID_TOKEN');
  });
});
