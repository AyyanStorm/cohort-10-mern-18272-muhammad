import { expect } from 'chai';
import sinon from 'sinon';

import authController from '../../../src/controllers/authController.js';
import userController from '../../../src/controllers/userController.js';
import authService from '../../../src/services/authService.js';
import userService from '../../../src/services/userService.js';

function createResponse() {
  return {
    statusCode: 200,
    body: undefined,
    cookies: [],
    clearedCookies: [],
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    cookie(name, value, options) {
      this.cookies.push({ name, value, options });
      return this;
    },
    clearCookie(name, options) {
      this.clearedCookies.push({ name, options });
      return this;
    },
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('auth controllers', function () {
  afterEach(function () {
    sinon.restore();
  });

  it('signup responds 201 with the created user and sets both auth cookies', async function () {
    sinon.stub(authService, 'signup').resolves({
      user: { id: 1, email: 'a@b.co' },
      token: 'jwt-token',
      refreshToken: 'refresh-jwt',
    });
    const req = { body: { name: 'A', email: 'a@b.co', password: 'password123' } };
    const res = createResponse();

    authController.signup(req, res, sinon.spy());
    await flush();

    expect(res.statusCode).to.equal(201);
    expect(res.body).to.deep.equal({
      success: true,
      data: { user: { id: 1, email: 'a@b.co' }, token: 'jwt-token' },
    });
    expect(res.cookies).to.have.lengthOf(2);
    expect(res.cookies[0].name).to.equal('token');
    expect(res.cookies[0].options).to.include({ httpOnly: true, sameSite: 'strict', path: '/api' });
    expect(res.cookies[1].name).to.equal('refresh_token');
    expect(res.cookies[1].value).to.equal('refresh-jwt');
    expect(res.cookies[1].options).to.include({ httpOnly: true, sameSite: 'strict', path: '/api/auth' });
  });

  it('login responds 200 with the token and sets both auth cookies', async function () {
    sinon.stub(authService, 'login').resolves({
      token: 'jwt-token',
      refreshToken: 'refresh-jwt',
      user: { id: 2 },
    });
    const res = createResponse();

    authController.login({ body: {} }, res, sinon.spy());
    await flush();

    expect(res.statusCode).to.equal(200);
    expect(res.body.data.token).to.equal('jwt-token');
    expect(res.body.data).to.not.have.property('refreshToken');
    expect(res.cookies[0]).to.include({ name: 'token', value: 'jwt-token' });
    expect(res.cookies[1]).to.include({ name: 'refresh_token', value: 'refresh-jwt' });
  });

  it('logout forwards jti, session id, user id and expiry to the service', async function () {
    const logoutStub = sinon.stub(authService, 'logout').resolves();
    const res = createResponse();
    const req = { user: { id: 4, jti: 'j1', sid: 's1', exp: 1234 } };

    authController.logout(req, res, sinon.spy());
    await flush();

    expect(logoutStub.calledOnceWith({ jti: 'j1', sid: 's1', userId: 4, exp: 1234 })).to.equal(true);
    expect(res.clearedCookies).to.have.lengthOf(2);
    expect(res.clearedCookies[0]).to.include({ name: 'token' });
    expect(res.clearedCookies[1]).to.include({ name: 'refresh_token' });
    expect(res.body.data.message).to.equal('Logged out');
  });

  it('profile controller returns the current user', async function () {
    sinon.stub(userService, 'getProfile').resolves({ id: 5, email: 'me@example.com' });
    const res = createResponse();

    userController.me({ user: { id: 5 } }, res, sinon.spy());
    await flush();

    expect(res.body.data.user.id).to.equal(5);
  });

  it('forwards service errors to next', async function () {
    sinon.stub(authService, 'login').rejects(new Error('boom'));
    const next = sinon.spy();

    authController.login({ body: {} }, createResponse(), next);
    await flush();

    expect(next.calledOnce).to.equal(true);
    expect(next.firstCall.args[0].message).to.equal('boom');
  });
});
