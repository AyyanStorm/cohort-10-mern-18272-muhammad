import { expect } from 'chai';
import sinon from 'sinon';
import request from 'supertest';

import app from '../../src/app.js';
import env from '../../src/config/env.js';
import db, { migrateLatest, truncateAll } from '../helpers/db.js';

const SUPABASE_ID = '11111111-1111-4111-8111-111111111111';
const SUPABASE_ID_2 = '22222222-2222-4222-8222-222222222222';
const ACCESS_TOKEN = 'supabase-access-token-for-tests-123456';

function googleProfile(overrides = {}) {
  return {
    id: SUPABASE_ID,
    email: 'ada.google@example.com',
    email_confirmed_at: '2026-12-18T10:00:00.000Z',
    app_metadata: { provider: 'google' },
    identities: [{ provider: 'google' }],
    user_metadata: {
      full_name: 'Ada Google',
      avatar_url: 'https://lh3.googleusercontent.com/a/ada-avatar',
      email_verified: true,
    },
    ...overrides,
  };
}

function mockSupabaseProfile(profile) {
  return sinon.stub(global, 'fetch').resolves({
    ok: true,
    status: 200,
    json: async () => profile,
  });
}

function supabaseLogin(accessToken = ACCESS_TOKEN) {
  return request(app).post('/api/auth/supabase').send({ accessToken });
}

function parseCookie(setCookie = []) {
  return setCookie.find((value) => value.startsWith('token=')) || null;
}

describe('Supabase social auth', function () {
  this.timeout(20000);
  let originalSupabase;
  let fetchStub;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    originalSupabase = { ...env.supabase };
    env.supabase.url = 'https://test-project.supabase.co';
    env.supabase.anonKey = 'public-anon-key-for-tests';
    env.requireEmailVerification = false;
  });

  afterEach(function () {
    env.supabase.url = originalSupabase.url;
    env.supabase.anonKey = originalSupabase.anonKey;
    if (fetchStub) fetchStub.restore();
    fetchStub = null;
    sinon.restore();
  });

  it('creates a new Google user, sets the httpOnly cookie and enforces ownership', async function () {
    fetchStub = mockSupabaseProfile(googleProfile());

    const response = await supabaseLogin();

    expect(response.status).to.equal(200);
    expect(response.body.success).to.equal(true);
    expect(response.body.data.user).to.include({
      email: 'ada.google@example.com',
      name: 'Ada Google',
      auth_provider: 'google',
      avatar_url: 'https://lh3.googleusercontent.com/a/ada-avatar',
    });
    const cookie = parseCookie(response.headers['set-cookie']);
    expect(cookie).to.match(/HttpOnly/i);

    const row = await db('users').where({ email: 'ada.google@example.com' }).first();
    expect(row.supabase_user_id).to.equal(SUPABASE_ID);
    expect(row.password_hash).to.equal(null);
    expect(row.auth_provider).to.equal('google');
    expect(row.email_verified_at).to.not.equal(null);

    // The cookie authenticates normal protected routes.
    const agent = request.agent(app);
    const cookieValue = cookie.split(';')[0];
    const me = await agent.get('/api/users/me').set('Cookie', cookieValue);
    expect(me.status).to.equal(200);
    expect(me.body.data.user.email).to.equal('ada.google@example.com');

    const note = await agent.post('/api/notes').set('Cookie', cookieValue).send({ title: 'Google note' });
    expect(note.status).to.equal(201);
    expect(note.body.data.note.user_id).to.equal(row.id);

    // A raw Supabase token is not an app session token.
    const raw = await request(app).get('/api/users/me').set('Authorization', `Bearer ${ACCESS_TOKEN}`);
    expect(raw.status).to.equal(401);

    const authCall = fetchStub.firstCall;
    expect(authCall.args[0]).to.equal('https://test-project.supabase.co/auth/v1/user');
    expect(authCall.args[1].headers.Authorization).to.equal(`Bearer ${ACCESS_TOKEN}`);
    expect(authCall.args[1].headers.apikey).to.equal('public-anon-key-for-tests');
  });

  it('logs an existing Google user back into the same account without duplicates', async function () {
    fetchStub = mockSupabaseProfile(googleProfile());

    const first = await supabaseLogin();
    const second = await supabaseLogin();

    expect(first.status).to.equal(200);
    expect(second.status).to.equal(200);
    expect(second.body.data.user.id).to.equal(first.body.data.user.id);
    expect(await db('users').count({ count: '*' }).first()).to.deep.equal({ count: 1 });
  });

  it('creates a Facebook user and returns them on a second login', async function () {
    fetchStub = mockSupabaseProfile(
      googleProfile({
        id: SUPABASE_ID_2,
        email: 'ada.facebook@example.com',
        app_metadata: { provider: 'facebook' },
        identities: [{ provider: 'facebook' }],
        user_metadata: { name: 'Ada Facebook' },
      }),
    );

    const first = await supabaseLogin();
    expect(first.status).to.equal(200);
    expect(first.body.data.user).to.include({
      email: 'ada.facebook@example.com',
      name: 'Ada Facebook',
      auth_provider: 'facebook',
    });
    const row = await db('users').where({ email: 'ada.facebook@example.com' }).first();
    expect(row.auth_provider).to.equal('facebook');
    expect(row.supabase_user_id).to.equal(SUPABASE_ID_2);

    const second = await supabaseLogin();
    expect(second.status).to.equal(200);
    expect(second.body.data.user.id).to.equal(first.body.data.user.id);
    expect(await db('users').count({ count: '*' }).first()).to.deep.equal({ count: 1 });
  });

  it('creates an Apple user with a private relay email and handles it on return', async function () {
    const relayEmail = 'abc123xyz@privaterelay.appleid.com';
    fetchStub = mockSupabaseProfile(
      googleProfile({
        id: SUPABASE_ID_2,
        email: relayEmail,
        app_metadata: { provider: 'apple' },
        identities: [{ provider: 'apple' }],
        user_metadata: {},
      }),
    );

    const first = await supabaseLogin();
    expect(first.status).to.equal(200);
    expect(first.body.data.user.email).to.equal(relayEmail);
    expect(first.body.data.user.name).to.equal('abc123xyz');
    expect(first.body.data.user.auth_provider).to.equal('apple');

    const second = await supabaseLogin();
    expect(second.status).to.equal(200);
    expect(second.body.data.user.id).to.equal(first.body.data.user.id);
    const row = await db('users').where({ email: relayEmail }).first();
    expect(row.supabase_user_id).to.equal(SUPABASE_ID_2);
    expect(row.auth_provider).to.equal('apple');
  });

  it('links a verified provider identity to an existing password account without duplicating it', async function () {
    const signup = await request(app).post('/api/auth/signup').send({
      name: 'Ada Password',
      email: 'ada.google@example.com',
      password: 'password123',
    });
    expect(signup.status).to.equal(201);
    const existingId = signup.body.data.user.id;

    fetchStub = mockSupabaseProfile(googleProfile());
    const linked = await supabaseLogin();

    expect(linked.status).to.equal(200);
    expect(linked.body.data.user.id).to.equal(existingId);
    expect(await db('users').count({ count: '*' }).first()).to.deep.equal({ count: 1 });

    const row = await db('users').where({ id: existingId }).first();
    expect(row.supabase_user_id).to.equal(SUPABASE_ID);
    expect(row.password_hash).to.be.a('string');

    // The original password login still works after linking.
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ada.google@example.com', password: 'password123' });
    expect(login.status).to.equal(200);
  });

  it('refuses to link an existing account when the provider email is not verified', async function () {
    await request(app).post('/api/auth/signup').send({
      name: 'Ada Password',
      email: 'ada.google@example.com',
      password: 'password123',
    });

    fetchStub = mockSupabaseProfile(
      googleProfile({
        email_confirmed_at: null,
        confirmed_at: null,
        user_metadata: { full_name: 'Attacker', email_verified: false },
      }),
    );

    const response = await supabaseLogin();
    expect(response.status).to.equal(409);
    expect(response.body.error.code).to.equal('ACCOUNT_LINK_REQUIRES_VERIFIED_EMAIL');

    const row = await db('users').where({ email: 'ada.google@example.com' }).first();
    expect(row.supabase_user_id).to.equal(null);
  });

  it('rejects linking when the email belongs to a different Supabase identity', async function () {
    fetchStub = mockSupabaseProfile(googleProfile());
    await supabaseLogin();

    fetchStub.restore();
    fetchStub = mockSupabaseProfile(googleProfile({ id: SUPABASE_ID_2 }));

    const response = await supabaseLogin();
    expect(response.status).to.equal(409);
    expect(response.body.error.code).to.equal('ACCOUNT_LINK_CONFLICT');
    expect(await db('users').count({ count: '*' }).first()).to.deep.equal({ count: 1 });
  });

  it('rejects an invalid or expired Supabase token', async function () {
    fetchStub = sinon.stub(global, 'fetch').resolves({
      ok: false,
      status: 401,
      json: async () => ({ message: 'invalid JWT' }),
    });

    const response = await supabaseLogin();
    expect(response.status).to.equal(401);
    expect(response.body.error.code).to.equal('INVALID_SOCIAL_TOKEN');
  });

  it('returns a clear configuration error when Supabase env is missing', async function () {
    env.supabase.url = '';
    env.supabase.anonKey = '';

    const response = await supabaseLogin();
    expect(response.status).to.equal(503);
    expect(response.body.error.code).to.equal('SOCIAL_AUTH_NOT_CONFIGURED');
  });

  it('reports provider unavailability without creating an account', async function () {
    fetchStub = sinon.stub(global, 'fetch').rejects(new Error('network down'));

    const response = await supabaseLogin();
    expect(response.status).to.equal(503);
    expect(response.body.error.code).to.equal('SOCIAL_AUTH_UNAVAILABLE');
    expect(await db('users').count({ count: '*' }).first()).to.deep.equal({ count: 0 });
  });

  it('handles a first-login race without creating duplicate accounts', async function () {
    fetchStub = mockSupabaseProfile(googleProfile());

    const [a, b] = await Promise.all([supabaseLogin(), supabaseLogin()]);

    expect(a.status).to.equal(200);
    expect(b.status).to.equal(200);
    expect(a.body.data.user.id).to.equal(b.body.data.user.id);
    expect(await db('users').count({ count: '*' }).first()).to.deep.equal({ count: 1 });
    const rows = await db('users').where({ supabase_user_id: SUPABASE_ID });
    expect(rows).to.have.length(1);
  });

  it('ignores a client-supplied user id and trusts only Supabase identity', async function () {
    fetchStub = mockSupabaseProfile(googleProfile());

    const response = await request(app)
      .post('/api/auth/supabase')
      .send({ accessToken: ACCESS_TOKEN, userId: 999, email: 'victim@example.com' });

    expect(response.status).to.equal(200);
    expect(response.body.data.user.email).to.equal('ada.google@example.com');
    const victim = await db('users').where({ id: 999 }).first();
    expect(victim).to.equal(undefined);
  });

  it('verifies tokens through the Supabase user endpoint with timeout-safe fetch', async function () {
    fetchStub = mockSupabaseProfile(googleProfile());

    const response = await supabaseLogin('a'.repeat(32));
    expect(response.status).to.equal(200);
    expect(fetchStub.calledOnce).to.equal(true);
    expect(fetchStub.firstCall.args[1].signal).to.be.instanceOf(AbortSignal);
  });

  it('rejects malformed tokens before calling the provider', async function () {
    fetchStub = sinon.stub(global, 'fetch');

    const response = await supabaseLogin('short');
    expect(response.status).to.equal(400);
    expect(response.body.error.code).to.equal('VALIDATION_ERROR');
    expect(fetchStub.called).to.equal(false);
  });

  it('supports logout after social login and revokes the session', async function () {
    fetchStub = mockSupabaseProfile(googleProfile());

    const login = await supabaseLogin();
    const cookie = parseCookie(login.headers['set-cookie']).split(';')[0];

    const logout = await request(app).post('/api/auth/logout').set('Cookie', cookie);
    expect(logout.status).to.equal(200);
    const me = await request(app).get('/api/users/me').set('Cookie', cookie);
    expect(me.status).to.equal(401);
  });
});
