import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { generateTotp } from '../../src/utils/twoFactor.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

const PASSWORD = 'password123';
let counter = 0;

function nextUser() {
  counter += 1;
  return {
    name: 'Two Factor User',
    email: `twofactor-${Date.now()}-${counter}@example.com`,
    password: PASSWORD,
  };
}

async function signupUser() {
  const user = nextUser();
  const response = await request(app).post('/api/auth/signup').send(user);
  expect(response.status).to.equal(201);
  return { ...user, id: response.body.data.user.id, token: response.body.data.token };
}

function bearer(token) {
  return { Authorization: `Bearer ${token}` };
}

async function login(email, password = PASSWORD) {
  return request(app).post('/api/auth/login').send({ email, password });
}

describe('two-factor authentication API', function () {
  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
  });

  it('requires a signed-in session for 2FA management endpoints', async function () {
    const status = await request(app).get('/api/auth/2fa/status');
    expect(status.status).to.equal(401);
    const setup = await request(app).post('/api/auth/2fa/setup').send({ password: PASSWORD });
    expect(setup.status).to.equal(401);
    const enable = await request(app).post('/api/auth/2fa/enable').send({ code: '123456' });
    expect(enable.status).to.equal(401);
  });

  it('sets up, enables and enforces TOTP with replay protection and backup codes', async function () {
    const user = await signupUser();

    const statusBefore = await request(app).get('/api/auth/2fa/status').set(bearer(user.token));
    expect(statusBefore.status).to.equal(200);
    expect(statusBefore.body.data).to.deep.equal({ enabled: false, backupCodesRemaining: 0 });

    const badSetup = await request(app)
      .post('/api/auth/2fa/setup')
      .set(bearer(user.token))
      .send({ password: 'wrong-password' });
    expect(badSetup.status).to.equal(400);
    expect(badSetup.body.error.code).to.equal('INVALID_CURRENT_PASSWORD');

    const setup = await request(app)
      .post('/api/auth/2fa/setup')
      .set(bearer(user.token))
      .send({ password: PASSWORD });
    expect(setup.status).to.equal(200);
    expect(setup.body.data.secret).to.match(/^[A-Z2-7]+$/);
    expect(setup.body.data.otpauthUri).to.include('otpauth://totp/MemoSpace%3A');

    const secret = setup.body.data.secret;
    const badEnable = await request(app)
      .post('/api/auth/2fa/enable')
      .set(bearer(user.token))
      .send({ code: '000000' });
    expect(badEnable.status).to.equal(400);
    expect(badEnable.body.error.code).to.equal('INVALID_TWO_FACTOR_CODE');

    const enableCode = generateTotp(secret);
    const enable = await request(app)
      .post('/api/auth/2fa/enable')
      .set(bearer(user.token))
      .send({ code: enableCode });
    expect(enable.status).to.equal(200);
    const backupCodes = enable.body.data.backupCodes;
    expect(backupCodes).to.have.length(8);
    expect(backupCodes[0]).to.match(/^[a-z2-9]{4}-[a-z2-9]{4}$/);

    const statusAfter = await request(app).get('/api/auth/2fa/status').set(bearer(user.token));
    expect(statusAfter.body.data).to.deep.equal({ enabled: true, backupCodesRemaining: 8 });

    const secondSetup = await request(app)
      .post('/api/auth/2fa/setup')
      .set(bearer(user.token))
      .send({ password: PASSWORD });
    expect(secondSetup.status).to.equal(409);
    expect(secondSetup.body.error.code).to.equal('TWO_FACTOR_ALREADY_ENABLED');

    // Password login now stops at the challenge — no session cookie or token yet.
    const challenged = await login(user.email);
    expect(challenged.status).to.equal(200);
    expect(challenged.body.data.requiresTwoFactor).to.equal(true);
    expect(challenged.body.data.token).to.equal(undefined);
    expect(challenged.headers['set-cookie']).to.equal(undefined);
    const firstChallenge = challenged.body.data.challengeToken;

    // A challenge token must never work as an API credential.
    const challengeAsBearer = await request(app).get('/api/users/me').set(bearer(firstChallenge));
    expect(challengeAsBearer.status).to.equal(401);

    const wrongCode = await request(app)
      .post('/api/auth/login/2fa')
      .send({ challengeToken: firstChallenge, code: '123456' });
    expect(wrongCode.status).to.equal(401);
    expect(wrongCode.body.error.code).to.equal('INVALID_TWO_FACTOR_CODE');

    // Current TOTP code from the next step completes the login.
    const loginCode = generateTotp(secret, { time: Date.now() + 30_000 });
    const completed = await request(app)
      .post('/api/auth/login/2fa')
      .send({ challengeToken: firstChallenge, code: loginCode });
    expect(completed.status).to.equal(200);
    expect(completed.body.data.token).to.be.a('string');
    expect(completed.body.data.user.email).to.equal(user.email);
    expect(completed.headers['set-cookie']).to.be.an('array');

    const profile = await request(app).get('/api/users/me').set(bearer(completed.body.data.token));
    expect(profile.status).to.equal(200);

    // The challenge is one-time use.
    const replayChallenge = await request(app)
      .post('/api/auth/login/2fa')
      .send({ challengeToken: firstChallenge, code: loginCode });
    expect(replayChallenge.status).to.equal(401);
    expect(replayChallenge.body.error.code).to.equal('INVALID_TWO_FACTOR_CHALLENGE');

    // Same TOTP code cannot be reused in a fresh challenge.
    const secondChallengeResponse = await login(user.email);
    const secondChallenge = secondChallengeResponse.body.data.challengeToken;
    const reusedCode = await request(app)
      .post('/api/auth/login/2fa')
      .send({ challengeToken: secondChallenge, code: loginCode });
    expect(reusedCode.status).to.equal(401);
    expect(reusedCode.body.error.code).to.equal('TWO_FACTOR_CODE_USED');

    // Backup code works once, then is rejected.
    const backupLogin = await request(app)
      .post('/api/auth/login/2fa')
      .send({ challengeToken: secondChallenge, code: backupCodes[0] });
    expect(backupLogin.status).to.equal(200);
    expect(backupLogin.body.data.token).to.be.a('string');

    const thirdChallengeResponse = await login(user.email);
    const thirdChallenge = thirdChallengeResponse.body.data.challengeToken;
    const reusedBackup = await request(app)
      .post('/api/auth/login/2fa')
      .send({ challengeToken: thirdChallenge, code: backupCodes[0] });
    expect(reusedBackup.status).to.equal(401);
    expect(reusedBackup.body.error.code).to.equal('INVALID_TWO_FACTOR_CODE');

    const statusAfterBackup = await request(app).get('/api/auth/2fa/status').set(bearer(user.token));
    expect(statusAfterBackup.body.data.backupCodesRemaining).to.equal(7);

    // Regenerating codes needs password + valid factor.
    const regenerated = await request(app)
      .post('/api/auth/2fa/backup-codes')
      .set(bearer(user.token))
      .send({ password: PASSWORD, code: backupCodes[1] });
    expect(regenerated.status).to.equal(200);
    expect(regenerated.body.data.backupCodes).to.have.length(8);
    expect(regenerated.body.data.backupCodes[0]).to.not.equal(backupCodes[0]);

    // Disabling needs password + valid factor and restores normal login.
    const badDisable = await request(app)
      .post('/api/auth/2fa/disable')
      .set(bearer(user.token))
      .send({ password: 'wrong-password', code: regenerated.body.data.backupCodes[0] });
    expect(badDisable.status).to.equal(400);
    expect(badDisable.body.error.code).to.equal('INVALID_CURRENT_PASSWORD');

    const disabled = await request(app)
      .post('/api/auth/2fa/disable')
      .set(bearer(user.token))
      .send({ password: PASSWORD, code: regenerated.body.data.backupCodes[0] });
    expect(disabled.status).to.equal(200);

    const statusDisabled = await request(app).get('/api/auth/2fa/status').set(bearer(user.token));
    expect(statusDisabled.body.data).to.deep.equal({ enabled: false, backupCodesRemaining: 0 });

    const plainLogin = await login(user.email);
    expect(plainLogin.status).to.equal(200);
    expect(plainLogin.body.data.requiresTwoFactor).to.equal(undefined);
    expect(plainLogin.body.data.token).to.be.a('string');
  });

  it('rejects malformed 2FA payloads with 400', async function () {
    const user = await signupUser();
    const badCode = await request(app)
      .post('/api/auth/2fa/enable')
      .set(bearer(user.token))
      .send({ code: 'not-a-code' });
    expect(badCode.status).to.equal(400);
    expect(badCode.body.error.code).to.equal('VALIDATION_ERROR');

    const badChallenge = await request(app)
      .post('/api/auth/login/2fa')
      .send({ challengeToken: 'short', code: '123456' });
    expect(badChallenge.status).to.equal(400);
  });
});
