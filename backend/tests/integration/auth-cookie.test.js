import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

const USER = {
  name: 'Cookie User',
  email: 'cookie@example.com',
  password: 'password123',
};

function parseCookie(setCookie = []) {
  const raw = setCookie.find((value) => value.startsWith('token='));
  if (!raw) return null;
  const [pair, ...attributes] = raw.split(';').map((part) => part.trim());
  return {
    value: pair.slice('token='.length),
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

  it('sets an httpOnly, strict, /api-scoped cookie on signup', async function () {
    const response = await agent.post('/api/auth/signup').send(USER);

    expect(response.status).to.equal(201);
    const cookie = parseCookie(response.headers['set-cookie']);
    expect(cookie).to.not.equal(null);
    expect(cookie.value).to.be.a('string');
    expect(cookie.attributes).to.include('httponly');
    expect(cookie.attributes).to.include('samesite=strict');
    expect(cookie.attributes).to.include('path=/api');
    // Secure would make the cookie unusable over plain http in development.
    expect(cookie.attributes).to.not.include('secure');
  });

  it('issues a persistent cookie lasting at least 300 days', async function () {
    const response = await agent.post('/api/auth/signup').send(USER);
    const cookie = parseCookie(response.headers['set-cookie']);
    expect(cookie).to.not.equal(null);
    const maxAge = cookie.attributes.find((attribute) => attribute.startsWith('max-age='));
    expect(maxAge, 'cookie must have Max-Age').to.be.a('string');
    expect(Number(maxAge.split('=')[1])).to.be.greaterThan(300 * 24 * 60 * 60);
  });

  it('authenticates requests with the cookie alone', async function () {
    await agent.post('/api/auth/signup').send(USER);

    const me = await agent.get('/api/users/me');
    expect(me.status).to.equal(200);
    expect(me.body.data.user.email).to.equal(USER.email);

    const notes = await agent.get('/api/notes');
    expect(notes.status).to.equal(200);
  });

  it('sets the cookie on login too', async function () {
    await request(app).post('/api/auth/signup').send(USER);

    const response = await agent.post('/api/auth/login').send({
      email: USER.email,
      password: USER.password,
    });

    expect(response.status).to.equal(200);
    expect(parseCookie(response.headers['set-cookie'])).to.not.equal(null);
    expect((await agent.get('/api/users/me')).status).to.equal(200);
  });

  it('clears the cookie on logout and the session stops working', async function () {
    await agent.post('/api/auth/signup').send(USER);
    expect((await agent.get('/api/users/me')).status).to.equal(200);

    const logout = await agent.post('/api/auth/logout');
    expect(logout.status).to.equal(200);

    const cleared = parseCookie(logout.headers['set-cookie']);
    expect(cleared).to.not.equal(null);
    expect(cleared.value).to.equal('');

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
