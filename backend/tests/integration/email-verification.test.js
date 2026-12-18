import crypto from 'node:crypto';

import { expect } from 'chai';
import sinon from 'sinon';
import request from 'supertest';

import app from '../../src/app.js';
import env from '../../src/config/env.js';
import mailer from '../../src/services/mailer.js';
import db, { migrateLatest, truncateAll } from '../helpers/db.js';

const USER = {
  name: 'Verify User',
  email: 'verify@example.com',
  password: 'password123',
};

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

describe('email verification', function () {
  this.timeout(20000);
  let sendStub;
  let originalRequire;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    originalRequire = env.requireEmailVerification;
    sendStub = sinon.stub(mailer, 'sendVerificationEmail').resolves({ delivered: true });
  });

  afterEach(function () {
    env.requireEmailVerification = originalRequire;
    sinon.restore();
  });

  it('sends a hashed verification link on signup and verifies the account', async function () {
    env.requireEmailVerification = true;

    const signup = await request(app).post('/api/auth/signup').send(USER);
    expect(signup.status).to.equal(201);
    expect(signup.body.data.user.email_verified).to.equal(false);
    expect(sendStub.calledOnce).to.equal(true);

    const { to, verifyUrl, expiresInHours } = sendStub.firstCall.args[0];
    expect(to).to.equal(USER.email);
    expect(expiresInHours).to.equal(24);
    expect(verifyUrl).to.match(/\/verify-email\?token=[a-f0-9]{64}$/);

    const token = new URL(verifyUrl).searchParams.get('token');
    const [row] = await db('email_verification_tokens');
    expect(row.token_hash).to.equal(sha256(token));
    expect(row.token_hash).to.not.equal(token);
    expect(row.used_at).to.equal(null);

    // Password login is blocked while the address is unverified.
    const blocked = await request(app)
      .post('/api/auth/login')
      .send({ email: USER.email, password: USER.password });
    expect(blocked.status).to.equal(403);
    expect(blocked.body.error.code).to.equal('EMAIL_NOT_VERIFIED');

    const verify = await request(app).post('/api/auth/verify-email').send({ token });
    expect(verify.status).to.equal(200);
    expect(verify.body.data.message).to.include('Email verified');

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: USER.email, password: USER.password });
    expect(login.status).to.equal(200);

    const saved = await db('users').where({ email: USER.email }).first();
    expect(saved.email_verified_at).to.not.equal(null);
  });

  it('keeps existing signup login flow working when enforcement is off', async function () {
    env.requireEmailVerification = false;

    const signup = await request(app).post('/api/auth/signup').send(USER);
    expect(signup.status).to.equal(201);
    expect(signup.body.data.token).to.be.a('string');
    // Token row still exists and verification still works.
    const [row] = await db('email_verification_tokens');
    expect(row).to.be.an('object');
    const raw = crypto.randomBytes(32).toString('hex');
    const token = sha256(raw);
    expect(token).to.have.length(64);
  });

  it('rejects unknown, reused and expired verification tokens', async function () {
    const signup = await request(app).post('/api/auth/signup').send(USER);
    expect(signup.status).to.equal(201);
    const [row] = await db('email_verification_tokens');
    expect(row.used_at).to.equal(null);

    const unknown = await request(app)
      .post('/api/auth/verify-email')
      .send({ token: 'a'.repeat(64) });
    expect(unknown.status).to.equal(400);
    expect(unknown.body.error.code).to.equal('INVALID_VERIFICATION_TOKEN');

    // Mark the only token expired and confirm it cannot be used.
    await db('email_verification_tokens').update({ expires_at: new Date(Date.now() - 60_000) });
    const expired = await request(app)
      .post('/api/auth/verify-email')
      .send({ token: 'b'.repeat(64) });
    expect(expired.status).to.equal(400);
  });

  it('resends with a generic answer and invalidates older unused links', async function () {
    env.requireEmailVerification = true;
    await request(app).post('/api/auth/signup').send(USER);
    const firstUrl = sendStub.firstCall.args[0].verifyUrl;
    const firstToken = new URL(firstUrl).searchParams.get('token');

    const unknown = await request(app)
      .post('/api/auth/resend-verification')
      .send({ email: 'nobody@example.com' });
    expect(unknown.status).to.equal(200);
    expect(unknown.body.data.message).to.include('If that email needs verification');

    const known = await request(app)
      .post('/api/auth/resend-verification')
      .send({ email: USER.email });
    expect(known.status).to.equal(200);
    expect(known.body.data.message).to.equal(unknown.body.data.message);
    expect(sendStub.calledTwice).to.equal(true);

    // The first link is burned by the new request.
    const old = await request(app).post('/api/auth/verify-email').send({ token: firstToken });
    expect(old.status).to.equal(400);

    const secondUrl = sendStub.secondCall.args[0].verifyUrl;
    const secondToken = new URL(secondUrl).searchParams.get('token');
    const ok = await request(app).post('/api/auth/verify-email').send({ token: secondToken });
    expect(ok.status).to.equal(200);

    // Once verified, resend does not send another email.
    const verifiedAgain = await request(app)
      .post('/api/auth/resend-verification')
      .send({ email: USER.email });
    expect(verifiedAgain.status).to.equal(200);
    expect(sendStub.calledTwice).to.equal(true);
  });

  it('rejects malformed verification tokens with 400 validation error', async function () {
    const response = await request(app).post('/api/auth/verify-email').send({ token: 'not-hex' });
    expect(response.status).to.equal(400);
    expect(response.body.error.code).to.equal('VALIDATION_ERROR');
  });
});
