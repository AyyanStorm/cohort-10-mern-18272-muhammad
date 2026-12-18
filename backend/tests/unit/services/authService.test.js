import { expect } from 'chai';
import sinon from 'sinon';

import tokenRepository from '../../../src/repositories/tokenRepository.js';
import userRepository from '../../../src/repositories/userRepository.js';
import authService from '../../../src/services/authService.js';
import { AppError } from '../../../src/utils/AppError.js';
import { hashPassword } from '../../../src/utils/password.js';

describe('authService', function () {
  afterEach(function () {
    sinon.restore();
  });

  it('creates a user with a hashed password', async function () {
    sinon.stub(userRepository, 'findByEmail').resolves(undefined);
    const verificationStub = sinon.stub(authService, 'sendVerificationEmail').resolves();
    const createStub = sinon.stub(userRepository, 'create').resolves({
      id: 7,
      name: 'Ada',
      email: 'ada@example.com',
      created_at: new Date(),
    });

    const result = await authService.signup({
      name: 'Ada',
      email: 'ada@example.com',
      password: 'password123',
    });

    expect(result.user).to.deep.include({ id: 7, email: 'ada@example.com' });
    expect(result.user).to.not.have.property('password_hash');

    const created = createStub.firstCall.args[0];
    expect(created.passwordHash).to.be.a('string');
    expect(created.passwordHash).to.not.equal('password123');
    expect(verificationStub.calledOnceWithMatch({ id: 7, email: 'ada@example.com' })).to.equal(
      true,
    );
  });

  it('rejects a duplicate email with 409', async function () {
    sinon.stub(userRepository, 'findByEmail').resolves({ id: 1 });

    try {
      await authService.signup({ name: 'Ada', email: 'ada@example.com', password: 'password123' });
      expect.fail('expected signup to throw');
    } catch (error) {
      expect(error).to.be.instanceOf(AppError);
      expect(error.statusCode).to.equal(409);
      expect(error.code).to.equal('EMAIL_IN_USE');
    }
  });

  it('returns a token for valid credentials', async function () {
    const passwordHash = await hashPassword('password123');
    sinon.stub(userRepository, 'findByEmail').resolves({
      id: 3,
      name: 'Ada',
      email: 'ada@example.com',
      password_hash: passwordHash,
    });

    const result = await authService.login({ email: 'ada@example.com', password: 'password123' });

    expect(result.token).to.be.a('string');
    expect(result.user).to.deep.include({ id: 3, email: 'ada@example.com' });
  });

  it('rejects a wrong password with 401', async function () {
    const passwordHash = await hashPassword('password123');
    sinon.stub(userRepository, 'findByEmail').resolves({
      id: 3,
      email: 'ada@example.com',
      password_hash: passwordHash,
    });

    try {
      await authService.login({ email: 'ada@example.com', password: 'wrong-password' });
      expect.fail('expected login to throw');
    } catch (error) {
      expect(error.statusCode).to.equal(401);
      expect(error.code).to.equal('INVALID_CREDENTIALS');
    }
  });

  it('rejects an unknown email without leaking which field failed', async function () {
    sinon.stub(userRepository, 'findByEmail').resolves(undefined);

    try {
      await authService.login({ email: 'nobody@example.com', password: 'password123' });
      expect.fail('expected login to throw');
    } catch (error) {
      expect(error.statusCode).to.equal(401);
      expect(error.message).to.equal('Invalid email or password');
    }
  });

  it('revokes the token on logout', async function () {
    const revokeStub = sinon.stub(tokenRepository, 'revoke').resolves();
    const exp = Math.floor(Date.now() / 1000) + 3600;

    await authService.logout({ jti: 'token-id-1', userId: 9, exp });

    expect(revokeStub.calledOnce).to.equal(true);
    const args = revokeStub.firstCall.args[0];
    expect(args.jti).to.equal('token-id-1');
    expect(args.userId).to.equal(9);
    expect(args.expiresAt).to.be.instanceOf(Date);
  });

  it('requires a token id for logout', async function () {
    try {
      await authService.logout({ userId: 9 });
      expect.fail('expected logout to throw');
    } catch (error) {
      expect(error.statusCode).to.equal(400);
      expect(error.code).to.equal('INVALID_TOKEN');
    }
  });
});
