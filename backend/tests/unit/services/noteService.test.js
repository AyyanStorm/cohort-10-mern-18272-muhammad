import { expect } from 'chai';
import sinon from 'sinon';

import noteRepository from '../../../src/repositories/noteRepository.js';
import noteService from '../../../src/services/noteService.js';
import { AppError } from '../../../src/utils/AppError.js';

const NOTE = {
  id: 10,
  user_id: 1,
  title: 'Groceries',
  content: '<p>milk</p>',
  created_at: new Date(),
  updated_at: new Date(),
};

describe('noteService', function () {
  afterEach(function () {
    sinon.restore();
  });

  it('lists notes with pagination metadata', async function () {
    sinon
      .stub(noteRepository, 'listForUser')
      .resolves({ rows: [NOTE], total: 41 });

    const result = await noteService.list(1, { page: '2', limit: '20' });

    expect(result.notes).to.have.length(1);
    expect(result.pagination).to.deep.equal({
      page: 2,
      limit: 20,
      total: 41,
      pages: 3,
      hasMore: true,
    });
    expect(result.total).to.equal(41);
    expect(result.hasMore).to.equal(true);
  });

  it('clamps the page size to the maximum', async function () {
    const listStub = sinon.stub(noteRepository, 'listForUser').resolves({ rows: [], total: 0 });

    const result = await noteService.list(1, { limit: '500' });

    expect(result.pagination.limit).to.equal(50);
    expect(listStub.firstCall.args[1].limit).to.equal(50);
  });

  it('sanitises HTML when creating a note', async function () {
    const createStub = sinon.stub(noteRepository, 'create').callsFake(async (input) => ({
      ...NOTE,
      ...input,
    }));

    const note = await noteService.create(1, {
      title: 'Hello',
      content: '<p>safe</p><script>alert(1)</script><img src=x onerror=alert(1)>',
    });

    expect(createStub.calledOnce).to.equal(true);
    expect(note.content).to.not.include('<script>');
    expect(note.content).to.not.include('onerror');
    expect(note.content).to.include('<p>safe</p>');
  });

  it('returns 404 for a missing note', async function () {
    sinon.stub(noteRepository, 'findById').resolves(undefined);

    try {
      await noteService.get(1, 99);
      expect.fail('expected get to throw');
    } catch (error) {
      expect(error.statusCode).to.equal(404);
      expect(error.code).to.equal('NOTE_NOT_FOUND');
    }
  });

  it('returns 403 when the note belongs to another user', async function () {
    sinon.stub(noteRepository, 'findById').resolves({ ...NOTE, user_id: 2 });

    try {
      await noteService.get(1, NOTE.id);
      expect.fail('expected get to throw');
    } catch (error) {
      expect(error.statusCode).to.equal(403);
      expect(error.code).to.equal('NOTE_FORBIDDEN');
    }
  });

  it('rejects updates with no fields', async function () {
    sinon.stub(noteRepository, 'findById').resolves(NOTE);

    try {
      await noteService.update(1, NOTE.id, {});
      expect.fail('expected update to throw');
    } catch (error) {
      expect(error.statusCode).to.equal(400);
      expect(error.code).to.equal('NO_FIELDS');
    }
  });

  it('moves a note owned by the user to trash', async function () {
    sinon.stub(noteRepository, 'findById').resolves(NOTE);
    const softDeleteStub = sinon.stub(noteRepository, 'softDeleteForUser').resolves(1);
    sinon.stub(noteRepository, 'findByIdForUser').resolves({ ...NOTE, deleted_at: new Date() });

    await noteService.remove(1, NOTE.id);

    expect(softDeleteStub.calledOnceWith(NOTE.id, 1, NOTE.updated_at)).to.equal(true);
  });

  it('does not delete another user\'s note', async function () {
    sinon.stub(noteRepository, 'findById').resolves({ ...NOTE, user_id: 2 });
    const softDeleteStub = sinon.stub(noteRepository, 'softDeleteForUser');

    try {
      await noteService.remove(1, NOTE.id);
      expect.fail('expected remove to throw');
    } catch (error) {
      expect(error).to.be.instanceOf(AppError);
      expect(error.statusCode).to.equal(403);
    }
    expect(softDeleteStub.called).to.equal(false);
  });
});
