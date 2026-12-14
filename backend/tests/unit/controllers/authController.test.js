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

  it('signup responds 201 with the created user and sets the auth cookie', async function () {
    sinon.stub(authService, 'signup').resolves({ user: { id: 1, email: 'a@b.co' }, token: 'jwt-token' });
    const req = { body: { name: 'A', email: 'a@b.co', password: 'password123' } };
    const res = createResponse();

    authController.signup(req, res, sinon.spy());
    await flush();

    expect(res.statusCode).to.equal(201);
    expect(res.body).to.deep.equal({
      success: true,
      data: { user: { id: 1, email: 'a@b.co' }, token: 'jwt-token' },
    });
    expect(res.cookies).to.have.lengthOf(1);
    expect(res.cookies[0].name).to.equal('token');
    expect(res.cookies[0].options).to.include({ httpOnly: true, sameSite: 'strict', path: '/api' });
  });

  it('login responds 200 with the token and sets the auth cookie', async function () {
    sinon.stub(authService, 'login').resolves({ token: 'jwt-token', user: { id: 2 } });
    const res = createResponse();

    authController.login({ body: {} }, res, sinon.spy());
    await flush();

    expect(res.statusCode).to.equal(200);
    expect(res.body.data.token).to.equal('jwt-token');
    expect(res.cookies[0]).to.include({ name: 'token', value: 'jwt-token' });
  });

  it('logout forwards jti, user id and expiry to the service', async function () {
    const logoutStub = sinon.stub(authService, 'logout').resolves();
    const res = createResponse();
    const req = { user: { id: 4, jti: 'j1', exp: 1234 } };

    authController.logout(req, res, sinon.spy());
    await flush();

    expect(logoutStub.calledOnceWith({ jti: 'j1', userId: 4, exp: 1234 })).to.equal(true);
    expect(res.clearedCookies[0]).to.include({ name: 'token' });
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
