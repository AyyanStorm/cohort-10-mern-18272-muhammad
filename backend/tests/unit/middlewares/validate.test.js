import { expect } from 'chai';
import sinon from 'sinon';

import { validate } from '../../../src/middlewares/validate.js';
import { listNotesQuerySchema } from '../../../src/validators/note.js';

function createResponse() {
  return { statusCode: 200, body: undefined };
}

describe('validate middleware', function () {
  describe('query source', function () {
    function runValidate(query) {
      const req = { query };
      const res = createResponse();
      const next = sinon.spy();
      validate(listNotesQuerySchema, 'query')(req, res, next);
      return { req, next };
    }

    it('accepts the documented query parameters', function () {
      const { req, next } = runValidate({ search: 'roadmap', sort: 'title', page: '2' });

      expect(next.calledOnce).to.equal(true);
      expect(next.firstCall.args).to.have.length(0);
      expect(req.validatedQuery).to.include({ search: 'roadmap', sort: 'title' });
      expect(req.validatedQuery.page).to.equal(2);
    });

    it('rejects an unknown query parameter instead of ignoring it', function () {
      const { next } = runValidate({ q: 'roadmap' });

      expect(next.calledOnce).to.equal(true);
      const error = next.firstCall.args[0];
      expect(error).to.be.instanceOf(Error);
      expect(error.statusCode).to.equal(400);
      expect(error.code).to.equal('VALIDATION_ERROR');
      expect(error.message).to.contain('"q" is not allowed');
    });

    it('rejects a query with both a known and an unknown parameter', function () {
      const { next } = runValidate({ search: 'roadmap', nonsense: '1' });

      expect(next.firstCall.args[0].statusCode).to.equal(400);
      expect(next.firstCall.args[0].message).to.contain('"nonsense" is not allowed');
    });
  });

  describe('body source', function () {
    it('still strips unknown fields so older clients keep working', function () {
      const schema = { validate: (value, options) => ({ error: null, value, options }) };
      const req = { body: { title: 'x' } };
      const next = sinon.spy();

      validate(schema, 'body')(req, createResponse(), next);

      expect(next.calledOnce).to.equal(true);
      expect(next.firstCall.args).to.have.length(0);
    });
  });
});
