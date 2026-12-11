import { expect } from 'chai';
import sinon from 'sinon';

import { AppError } from '../../../src/utils/AppError.js';
import { errorHandler, notFound } from '../../../src/middlewares/errorHandler.js';

function createResponse() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe('errorHandler middleware', function () {
  it('turns an AppError into its status code and error code', function () {
    const req = { method: 'GET', originalUrl: '/api/notes/9', id: 'req-1' };
    const res = createResponse();
    const next = sinon.spy();

    errorHandler(new AppError('Note not found', 404, 'NOTE_NOT_FOUND'), req, res, next);

    expect(res.statusCode).to.equal(404);
    expect(res.body).to.deep.equal({
      success: false,
      error: { code: 'NOTE_NOT_FOUND', message: 'Note not found' },
    });
  });

  it('hides unknown error details behind a 500', function () {
    const req = { method: 'POST', originalUrl: '/api/notes', id: 'req-2' };
    const res = createResponse();

    errorHandler(new Error('kaboom'), req, res, () => {});

    expect(res.statusCode).to.equal(500);
    expect(res.body.error.code).to.equal('INTERNAL_ERROR');
    expect(res.body.error.message).to.equal('kaboom');
  });

  it('forwards a NOT_FOUND AppError from the 404 middleware', function () {
    const req = { method: 'DELETE', originalUrl: '/api/missing' };
    const next = sinon.spy();

    notFound(req, {}, next);

    const error = next.firstCall.args[0];
    expect(error).to.be.instanceOf(AppError);
    expect(error.statusCode).to.equal(404);
    expect(error.code).to.equal('NOT_FOUND');
  });
});
