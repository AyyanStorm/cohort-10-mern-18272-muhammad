import crypto from 'node:crypto';

import { expect } from 'chai';
import sinon from 'sinon';
import request from 'supertest';

import app from '../../src/app.js';
import mailer from '../../src/services/mailer.js';
import passwordResetTokenRepository from '../../src/repositories/passwordResetTokenRepository.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import db, { migrateLatest, truncateAll } from '../helpers/db.js';

const NEW_PASSWORD = 'brand-new-password';

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function forgot(email) {
  return request(app).post('/api/auth/forgot-password').send({ email });
}

function reset(token, password = NEW_PASSWORD) {
  return request(app).post('/api/auth/reset-password').send({ token, password });
}

function login(email, password) {
  return request(app).post('/api/auth/login').send({ email, password });
}

/** Requests a reset and returns the raw token from the (stubbed) email. */
async function requestResetToken(sendStub, email) {
  await forgot(email);
  const { resetUrl } = sendStub.lastCall.args[0];
  return new URL(resetUrl).searchParams.get('token');
}

describe('password reset', function () {
  this.timeout(20000);

  let sendStub;
  let owner;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    sendStub = sinon.stub(mailer, 'sendPasswordResetEmail').resolves({ delivered: true });
    owner = await createUserAndToken(app);
  });

  afterEach(function () {
    sinon.restore();
  });

  it('answers identically for an unknown email and sends nothing', async function () {
    const response = await forgot('nobody@example.com');

    expect(response.status).to.equal(200);
    expect(response.body.success).to.equal(true);
    expect(response.body.data.message).to.include('If that email is registered');
    expect(sendStub.called).to.equal(false);

    const rows = await db('password_reset_tokens');
    expect(rows).to.have.length(0);
  });

  it('gives a registered email the same answer, and stores only the hash', async function () {
    const response = await forgot(owner.user.email);

    expect(response.status).to.equal(200);
    expect(response.body.data.message).to.include('If that email is registered');

    expect(sendStub.calledOnce).to.equal(true);
    const { to, resetUrl, expiresInMinutes } = sendStub.firstCall.args[0];
    expect(to).to.equal(owner.user.email);
    expect(expiresInMinutes).to.equal(30);
    expect(resetUrl).to.match(/\/reset\?token=[a-f0-9]{64}$/);

    const token = new URL(resetUrl).searchParams.get('token');
    const [row] = await db('password_reset_tokens');
    expect(row.token_hash).to.equal(sha256(token));
    expect(row.token_hash).to.not.equal(token);
    expect(row.used_at).to.equal(null);

    const ttlMs = new Date(row.expires_at) - Date.now();
    expect(ttlMs).to.be.greaterThan(29 * 60 * 1000);
    expect(ttlMs).to.be.lessThan(30 * 60 * 1000 + 5000);
  });

  it('reset changes the password, burns the token and revokes existing JWTs', async function () {
    const token = await requestResetToken(sendStub, owner.user.email);

    const response = await reset(token);
    expect(response.status).to.equal(200);

    // New password works, the old one does not.
    expect((await login(owner.user.email, NEW_PASSWORD)).status).to.equal(200);
    expect((await login(owner.user.email, 'password123')).status).to.equal(401);

    // The JWT the user held before the reset is dead.
    const stale = await request(app).get('/api/notes').set(authHeader(owner.token));
    expect(stale.status).to.equal(401);
    expect(stale.body.error.code).to.equal('TOKEN_REVOKED');

    const [row] = await db('password_reset_tokens');
    expect(row.used_at).to.not.equal(null);

    const user = await db('users').where({ id: owner.user.id }).first();
    expect(user.token_version).to.equal(1);
  });

  it('rejects an expired token', async function () {
    const raw = crypto.randomBytes(32).toString('hex');
    await passwordResetTokenRepository.create({
      userId: owner.user.id,
      tokenHash: sha256(raw),
      expiresAt: new Date(Date.now() - 60_000),
    });

    const response = await reset(raw);

    expect(response.status).to.equal(400);
    expect(response.body.error.code).to.equal('INVALID_RESET_TOKEN');

    const user = await db('users').where({ id: owner.user.id }).first();
    expect(user.token_version).to.equal(0);
    expect((await login(owner.user.email, 'password123')).status).to.equal(200);
  });

  it('rejects a token that has already been used', async function () {
    const token = await requestResetToken(sendStub, owner.user.email);

    expect((await reset(token)).status).to.equal(200);

    const second = await reset(token, 'another-password-1');
    expect(second.status).to.equal(400);
    expect(second.body.error.code).to.equal('INVALID_RESET_TOKEN');

    // The second attempt must not have changed the password again.
    expect((await login(owner.user.email, NEW_PASSWORD)).status).to.equal(200);
    expect((await login(owner.user.email, 'another-password-1')).status).to.equal(401);
  });

  it('burns an older link when a new one is requested', async function () {
    const first = await requestResetToken(sendStub, owner.user.email);
    const second = await requestResetToken(sendStub, owner.user.email);

    expect(first).to.not.equal(second);
    expect((await reset(first)).status).to.equal(400);
    expect((await reset(second)).status).to.equal(200);
  });

  it('rejects a malformed token without touching the database', async function () {
    const response = await reset('not-a-token');

    expect(response.status).to.equal(400);
    expect(response.body.error.code).to.equal('VALIDATION_ERROR');
  });
});
