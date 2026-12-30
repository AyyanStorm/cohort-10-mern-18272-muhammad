import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

const USER = {
  name: 'Cookie User',
  email: 'cookie@example.com',
  password: 'password123',
};

function parseCookie(setCookie = [], name = 'token') {
  const prefix = `${name}=`;
  const raw = setCookie.find((value) => value.startsWith(prefix));
  if (!raw) return null;
  const [pair, ...attributes] = raw.split(';').map((part) => part.trim());
  return {
    value: pair.slice(prefix.length),
    attributes: attributes.map((attribute) => attribute.toLowerCase()),
    raw,
  };
}

describe('auth cookie flow', function () {
  let agent;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    // A supertest agent keeps the cookie jar between requests, like a browser.
    agent = request.agent(app);
  });

  it('sets httpOnly, strict access and refresh cookies on signup', async function () {
    const response = await agent.post('/api/auth/signup').send(USER);

    expect(response.status).to.equal(201);
    const access = parseCookie(response.headers['set-cookie'], 'token');
    const refresh = parseCookie(response.headers['set-cookie'], 'refresh_token');
    expect(access).to.not.equal(null);
    expect(refresh).to.not.equal(null);
    expect(access.value).to.be.a('string');
    expect(refresh.value).to.be.a('string');

    for (const cookie of [access, refresh]) {
      expect(cookie.attributes).to.include('httponly');
      expect(cookie.attributes).to.include('samesite=strict');
      expect(cookie.attributes).to.not.include('secure');
    }
    expect(access.attributes).to.include('path=/api');
    expect(refresh.attributes).to.include('path=/api/auth');
    expect(response.body.data).to.not.have.property('refreshToken');
  });

  it('issues access and refresh cookies lasting about one week', async function () {
    const response = await agent.post('/api/auth/signup').send(USER);

    for (const name of ['token', 'refresh_token']) {
      const cookie = parseCookie(response.headers['set-cookie'], name);
      expect(cookie, `${name} cookie missing`).to.not.equal(null);
      const maxAge = cookie.attributes.find((attribute) => attribute.startsWith('max-age='));
      expect(maxAge, `${name} cookie must have Max-Age`).to.be.a('string');
      const seconds = Number(maxAge.split('=')[1]);
      expect(seconds).to.be.greaterThan(6 * 24 * 60 * 60);
      expect(seconds).to.be.at.most(7 * 24 * 60 * 60 + 60);
    }
  });

  it('authenticates requests with the access cookie alone', async function () {
    await agent.post('/api/auth/signup').send(USER);

    const me = await agent.get('/api/users/me');
    expect(me.status).to.equal(200);
    expect(me.body.data.user.email).to.equal(USER.email);

    const notes = await agent.get('/api/notes');
    expect(notes.status).to.equal(200);
  });

  it('sets both cookies on login too', async function () {
    await request(app).post('/api/auth/signup').send(USER);

    const response = await agent.post('/api/auth/login').send({
      email: USER.email,
      password: USER.password,
    });

    expect(response.status).to.equal(200);
    expect(parseCookie(response.headers['set-cookie'], 'token')).to.not.equal(null);
    expect(parseCookie(response.headers['set-cookie'], 'refresh_token')).to.not.equal(null);
    expect((await agent.get('/api/users/me')).status).to.equal(200);
  });

  it('clears both cookies on logout and the session stops working', async function () {
    await agent.post('/api/auth/signup').send(USER);
    expect((await agent.get('/api/users/me')).status).to.equal(200);

    const logout = await agent.post('/api/auth/logout');
    expect(logout.status).to.equal(200);

    for (const name of ['token', 'refresh_token']) {
      const cleared = parseCookie(logout.headers['set-cookie'], name);
      expect(cleared, `${name} cookie was not cleared`).to.not.equal(null);
      expect(cleared.value).to.equal('');
    }

    const after = await agent.get('/api/users/me');
    expect(after.status).to.equal(401);
  });

  it('still accepts the Authorization header as a fallback', async function () {
    await request(app).post('/api/auth/signup').send(USER);
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: USER.email, password: USER.password });

    const me = await request(app)
      .get('/api/users/me')
      .set('Authorization', `Bearer ${login.body.data.token}`);

    expect(me.status).to.equal(200);
  });
});
