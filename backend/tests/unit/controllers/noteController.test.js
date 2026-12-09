import { expect } from 'chai';
import sinon from 'sinon';

import noteController from '../../../src/controllers/noteController.js';
import noteService from '../../../src/services/noteService.js';

function createResponse() {
  return {
    statusCode: 200,
    body: undefined,
    ended: false,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    end() {
      this.ended = true;
      return this;
    },
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('noteController', function () {
  afterEach(function () {
    sinon.restore();
  });

  it('lists notes for the authenticated user', async function () {
    sinon.stub(noteService, 'list').resolves({ notes: [], pagination: {} });
    const res = createResponse();

    noteController.list({ user: { id: 3 }, query: {} }, res, sinon.spy());
    await flush();

    expect(res.body).to.deep.equal({ success: true, data: { notes: [], pagination: {} } });
  });

  it('creates a note and responds 201', async function () {
    sinon.stub(noteService, 'create').resolves({ id: 1, title: 'Hi' });
    const res = createResponse();

    noteController.create({ user: { id: 3 }, body: { title: 'Hi' } }, res, sinon.spy());
    await flush();

    expect(res.statusCode).to.equal(201);
    expect(res.body.data.note.id).to.equal(1);
  });

  it('parses the id param when fetching a note', async function () {
    const getStub = sinon.stub(noteService, 'get').resolves({ id: 12 });
    const res = createResponse();

    noteController.get({ user: { id: 3 }, params: { id: '12' } }, res, sinon.spy());
    await flush();

    expect(getStub.calledWith(3, 12)).to.equal(true);
    expect(res.body.data.note.id).to.equal(12);
  });

  it('updates a note', async function () {
    sinon.stub(noteService, 'update').resolves({ id: 5, title: 'New' });
    const res = createResponse();

    noteController.update(
      { user: { id: 3 }, params: { id: '5' }, body: { title: 'New' } },
      res,
      sinon.spy(),
    );
    await flush();

    expect(res.body.data.note.title).to.equal('New');
  });

  it('removes a note with 204', async function () {
    sinon.stub(noteService, 'remove').resolves();
    const res = createResponse();

    noteController.remove({ user: { id: 3 }, params: { id: '8' } }, res, sinon.spy());
    await flush();

    expect(res.statusCode).to.equal(204);
    expect(res.ended).to.equal(true);
  });
});
