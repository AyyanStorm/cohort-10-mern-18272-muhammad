import { expect } from 'chai';
import sinon from 'sinon';

import sessionRepository from '../../../src/repositories/sessionRepository.js';
import tokenRepository from '../../../src/repositories/tokenRepository.js';
import userRepository from '../../../src/repositories/userRepository.js';
import { authenticateSocket } from '../../../src/sockets/index.js';
import { signAccessToken } from '../../../src/utils/jwt.js';

function createSocket(token) {
  return {
    handshake: { auth: token ? { token } : {}, headers: {} },
    data: {},
    join: sinon.spy(),
  };
}

describe('socket authentication', function () {
  afterEach(function () {
    sinon.restore();
  });

  it('joins the user room for a valid token', async function () {
    sinon.stub(sessionRepository, 'isActive').resolves(true);
    sinon.stub(tokenRepository, 'isRevoked').resolves(false);
    sinon.stub(userRepository, 'findAuthById').resolves({ id: 12, token_version: 0 });
    const { token } = signAccessToken({ id: 12, email: 'socket@example.com' });
    const socket = createSocket(token);
    const next = sinon.spy();

    await authenticateSocket(socket, next);

    expect(next.firstCall.args).to.have.length(0);
    expect(socket.data.user).to.deep.equal({ id: 12, email: 'socket@example.com' });
    expect(socket.join.calledOnceWith('user:12')).to.equal(true);
  });

  it('rejects a missing token', async function () {
    const next = sinon.spy();

    await authenticateSocket(createSocket(null), next);

    expect(next.firstCall.args[0]).to.be.instanceOf(Error);
    expect(next.firstCall.args[0].message).to.equal('UNAUTHENTICATED');
  });

  it('rejects an invalid token', async function () {
    const next = sinon.spy();

    await authenticateSocket(createSocket('not-a-jwt'), next);

    expect(next.firstCall.args[0].message).to.equal('INVALID_TOKEN');
  });

  it('rejects a revoked token', async function () {
    sinon.stub(tokenRepository, 'isRevoked').resolves(true);
    const { token } = signAccessToken({ id: 2, email: 'revoked@example.com' });
    const next = sinon.spy();

    await authenticateSocket(createSocket(token), next);

    expect(next.firstCall.args[0].message).to.equal('TOKEN_REVOKED');
  });
});
