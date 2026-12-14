import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import db, { migrateLatest, truncateAll } from '../helpers/db.js';

function patchMe(token, body) {
  return request(app).patch('/api/users/me').set(authHeader(token)).send(body);
}

function login(email, password) {
  return request(app).post('/api/auth/login').send({ email, password });
}

describe('profile editing', function () {
  this.timeout(20000);

  let owner;
  let other;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    owner = await createUserAndToken(app);
    other = await createUserAndToken(app);
  });

  it('updates the name and returns the fresh profile', async function () {
    const response = await patchMe(owner.token, { name: '  Ada Lovelace  ' });

    expect(response.status).to.equal(200);
    expect(response.body.data.user.name).to.equal('Ada Lovelace');
    expect(response.body.data.user.email).to.equal(owner.user.email);
    // No email/password change: no session rotation, no token in the body.
    expect(response.body.data.token).to.equal(undefined);

    const me = await request(app).get('/api/users/me').set(authHeader(owner.token));
    expect(me.body.data.user.name).to.equal('Ada Lovelace');
  });

  it('rejects wrong currentPassword with 400 and leaves the password alone', async function () {
    const response = await patchMe(owner.token, {
      currentPassword: 'not-my-password',
      newPassword: 'new-password-123',
    });

    expect(response.status).to.equal(400);
    expect(response.body.error.code).to.equal('INVALID_CURRENT_PASSWORD');

    expect((await login(owner.user.email, 'password123')).status).to.equal(200);
    expect((await login(owner.user.email, 'new-password-123')).status).to.equal(401);

    const [row] = await db('users').where({ id: owner.user.id });
    expect(row.token_version).to.equal(0);
  });

  it('rejects a duplicate email with 409 and keeps the old address', async function () {
    const response = await patchMe(owner.token, { email: other.user.email.toUpperCase() });

    expect(response.status).to.equal(409);
    expect(response.body.error.code).to.equal('EMAIL_IN_USE');

    const me = await request(app).get('/api/users/me').set(authHeader(owner.token));
    expect(me.body.data.user.email).to.equal(owner.user.email);
  });

  it('changes the email, lowercased, and signs out every other session', async function () {
    const secondSession = (await login(owner.user.email, 'password123')).body.data.token;
    const newEmail = `  Ada.${Date.now()}@Example.COM `;

    const response = await patchMe(owner.token, { email: newEmail });

    expect(response.status).to.equal(200);
    const lowered = newEmail.trim().toLowerCase();
    expect(response.body.data.user.email).to.equal(lowered);

    // Fresh token for the device that made the change; the cookie is set too.
    expect(response.body.data.token).to.be.a('string');
    expect(response.headers['set-cookie'].join(';')).to.match(/token=/);

    // The requesting session's old token is revoked, and so is any other login.
    expect((await request(app).get('/api/users/me').set(authHeader(owner.token))).status).to.equal(401);
    expect(
      (await request(app).get('/api/users/me').set(authHeader(secondSession))).status,
    ).to.equal(401);
    expect(
      (await request(app).get('/api/users/me').set(authHeader(response.body.data.token))).status,
    ).to.equal(200);

    expect((await login(lowered, 'password123')).status).to.equal(200);
    expect((await login(owner.user.email, 'password123')).status).to.equal(401);
  });

  it('changes the password with bcrypt, rotates this session and revokes others', async function () {
    const secondSession = (await login(owner.user.email, 'password123')).body.data.token;

    const response = await patchMe(owner.token, {
      currentPassword: 'password123',
      newPassword: 'fresh-password-9',
    });

    expect(response.status).to.equal(200);
    expect(response.body.data.token).to.be.a('string');

    // Old password fails, new one works.
    expect((await login(owner.user.email, 'password123')).status).to.equal(401);
    expect((await login(owner.user.email, 'fresh-password-9')).status).to.equal(200);

    // Both previous tokens are dead; the returned one works.
    expect((await request(app).get('/api/users/me').set(authHeader(owner.token))).status).to.equal(401);
    expect(
      (await request(app).get('/api/users/me').set(authHeader(secondSession))).status,
    ).to.equal(401);
    expect(
      (await request(app).get('/api/users/me').set(authHeader(response.body.data.token))).status,
    ).to.equal(200);

    const [row] = await db('users').where({ id: owner.user.id });
    expect(row.token_version).to.equal(1);
    expect(row.password_hash.startsWith('$2')).to.equal(true);
  });

  it('does not rotate the session when nothing security-relevant changed', async function () {
    const ai = await patchMe(owner.token, { aiSuggestionsEnabled: false });
    expect(ai.status).to.equal(200);
    expect(ai.body.data.user.aiSuggestionsEnabled).to.equal(false);
    expect(ai.body.data.token).to.equal(undefined);

    const again = await patchMe(owner.token, { name: 'Same Email' });
    expect(again.status).to.equal(200);
    expect(again.body.data.token).to.equal(undefined);
    expect((await request(app).get('/api/users/me').set(authHeader(owner.token))).status).to.equal(200);
  });

  it('validates the payload with Joi', async function () {
    const cases = [
      { name: '' },
      { name: 'x'.repeat(101) },
      { email: 'not-an-email' },
      { newPassword: 'short' },
      { newPassword: 'long-enough-123' }, // missing currentPassword
      { currentPassword: 'password123' }, // missing newPassword
      {},
    ];

    for (const body of cases) {
      const response = await patchMe(owner.token, body);
      expect(response.status, JSON.stringify(body)).to.equal(400);
      expect(response.body.error.code, JSON.stringify(body)).to.equal('VALIDATION_ERROR');
    }

    const unauth = await request(app).patch('/api/users/me').send({ name: 'X' });
    expect(unauth.status).to.equal(401);
  });
});
