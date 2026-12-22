import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { db } from '../../src/config/db.js';
import integrationService from '../../src/services/integrationService.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

describe('Integration framework and token vault (P5.4)', function () {
  this.timeout(40000);

  let owner;
  let other;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    owner = await createUserAndToken(app, { name: 'Integrator' });
    other = await createUserAndToken(app, { name: 'Other' });
  });

  it('lists all providers as blocked until credentials exist and returns 503 for connect', async function () {
    delete process.env.GOOGLE_DRIVE_CLIENT_ID;
    delete process.env.GOOGLE_DRIVE_CLIENT_SECRET;
    const catalog = await request(app).get('/api/integrations').set(authHeader(owner.token));
    expect(catalog.status).to.equal(200);
    const ids = catalog.body.data.providers.map((p) => p.id);
    ['google_drive', 'google_calendar', 'gmail', 'outlook', 'onedrive', 'dropbox', 'slack', 'discord', 'teams', 'zoom', 'github', 'zapier', 'make', 'n8n']
      .forEach((id) => expect(ids).to.include(id));
    const drive = catalog.body.data.providers.find((p) => p.id === 'google_drive');
    expect(drive.configured).to.equal(false);
    expect(drive.connection).to.equal(null);
    expect(drive.requiredEnv).to.deep.equal(['GOOGLE_DRIVE_CLIENT_ID', 'GOOGLE_DRIVE_CLIENT_SECRET']);

    const connect = await request(app).post('/api/integrations/google_drive/connect').set(authHeader(owner.token));
    expect(connect.status).to.equal(503);
    expect(connect.body.error.code).to.equal('PROVIDER_NOT_CONFIGURED');
  });

  it('encrypts tokens at rest in the vault and scopes connections per user', async function () {
    const saved = await integrationService.saveConnection(owner.user.id, 'github', {
      accessToken: 'gho_secret_access_token',
      refreshToken: 'ghr_secret_refresh_token',
      scopes: ['repo'],
      expiresAt: new Date(Date.now() + 3600_000),
      accountLabel: 'octocat',
    });
    expect(saved.connection.provider).to.equal('github');
    expect(saved.connection.accountLabel).to.equal('octocat');

    const row = await db('integration_connections').where({ user_id: owner.user.id, provider: 'github' }).first();
    expect(row.encrypted_access_token).to.not.include('gho_secret_access_token');
    expect(row.encrypted_access_token).to.match(/^v1\./);
    expect(row.encrypted_refresh_token).to.not.include('ghr_secret_refresh_token');

    const decrypted = await integrationService.getConnectionToken(owner.user.id, 'github');
    expect(decrypted.accessToken).to.equal('gho_secret_access_token');
    expect(decrypted.refreshToken).to.equal('ghr_secret_refresh_token');

    const list = await request(app).get('/api/integrations').set(authHeader(owner.token));
    const github = list.body.data.providers.find((p) => p.id === 'github');
    expect(github.connection.accountLabel).to.equal('octocat');
    expect(JSON.stringify(list.body.data)).to.not.include('gho_secret_access_token');

    const denied = await request(app).delete('/api/integrations/connections/github').set(authHeader(other.token));
    expect(denied.status).to.equal(404);

    const revoked = await request(app).delete('/api/integrations/connections/github').set(authHeader(owner.token));
    expect(revoked.status).to.equal(200);
    let error = null;
    try {
      await integrationService.getConnectionToken(owner.user.id, 'github');
    } catch (err) {
      error = err;
    }
    expect(error).to.not.equal(null);
    expect(error.code).to.equal('INTEGRATION_NOT_CONNECTED');
  });

  it('runs the OAuth connect/callback flow when credentials are configured and validates state', async function () {
    process.env.GOOGLE_DRIVE_CLIENT_ID = 'test-client-id';
    process.env.GOOGLE_DRIVE_CLIENT_SECRET = 'test-client-secret';
    const originalFetch = global.fetch;
    global.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ access_token: 'ya29.test-token', refresh_token: '1//refresh', expires_in: 3600, scope: 'drive.file' }),
    });
    try {
      const connect = await request(app).post('/api/integrations/google_drive/connect').set(authHeader(owner.token));
      expect(connect.status).to.equal(200);
      const authUrl = new URL(connect.body.data.authUrl);
      expect(authUrl.hostname).to.equal('accounts.google.com');
      expect(authUrl.searchParams.get('client_id')).to.equal('test-client-id');
      expect(authUrl.searchParams.get('redirect_uri')).to.include('/api/integrations/google_drive/callback');
      const state = authUrl.searchParams.get('state');
      expect(state).to.be.a('string').with.length.greaterThan(20);

      const badState = await request(app).get('/api/integrations/google_drive/callback?code=abc&state=wrong');
      expect(badState.status).to.equal(302);
      expect(badState.headers.location).to.include('error=INTEGRATION_OAUTH_STATE_INVALID');

      const callback = await request(app).get(`/api/integrations/google_drive/callback?code=abc&state=${state}`);
      expect(callback.status).to.equal(302);
      expect(callback.headers.location).to.include('connected=google_drive');

      const row = await db('integration_connections').where({ user_id: owner.user.id, provider: 'google_drive' }).first();
      expect(row).to.be.ok;
      expect(row.encrypted_access_token).to.not.include('ya29.test-token');
      const token = await integrationService.getConnectionToken(owner.user.id, 'google_drive');
      expect(token.accessToken).to.equal('ya29.test-token');
      expect(token.refreshToken).to.equal('1//refresh');

      const reused = await request(app).get(`/api/integrations/google_drive/callback?code=abc&state=${state}`);
      expect(reused.headers.location).to.include('error=INTEGRATION_OAUTH_STATE_INVALID');
    } finally {
      global.fetch = originalFetch;
      delete process.env.GOOGLE_DRIVE_CLIENT_ID;
      delete process.env.GOOGLE_DRIVE_CLIENT_SECRET;
    }
  });
});
