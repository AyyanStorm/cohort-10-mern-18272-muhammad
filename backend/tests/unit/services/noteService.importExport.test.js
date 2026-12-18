import { expect } from 'chai';
import sinon from 'sinon';

import noteRepository from '../../../src/repositories/noteRepository.js';
import noteService from '../../../src/services/noteService.js';
import { setSocketServer } from '../../../src/sockets/emitter.js';

describe('noteService import/export', function () {
  let emitted;

  beforeEach(function () {
    emitted = [];
    setSocketServer({
      to: (room) => ({
        emit: (event, payload) => emitted.push({ room, event, payload }),
      }),
    });
  });

  afterEach(function () {
    sinon.restore();
    setSocketServer(null);
  });

  it('streams the notes in batches with their export fields', async function () {
    const pageStub = sinon.stub(noteRepository, 'pageForExport');
    pageStub
      .onFirstCall()
      .resolves([
        { id: 1, title: 'One', content: '<p>a</p>', created_at: 'c', updated_at: 'u' },
        { id: 2, title: 'Two', content: '<p>b</p>', created_at: 'c', updated_at: 'u' },
      ])
      .onSecondCall()
      .resolves([]);

    const batches = [];
    for await (const batch of noteService.iterateExport(3, 2)) {
      batches.push(batch);
    }

    expect(batches).to.have.length(1);
    expect(batches[0]).to.have.length(2);
    expect(batches[0][0]).to.deep.include({ id: 1, title: 'One' });
    expect(pageStub.firstCall.args[1]).to.deep.equal({ afterId: 0, limit: 2 });
    expect(pageStub.secondCall.args[1]).to.deep.equal({ afterId: 2, limit: 2 });
  });

  it('imports new notes, skips duplicates and reports invalid entries', async function () {
    sinon.stub(noteRepository, 'allForUser').resolves([
      { id: 1, user_id: 3, title: 'Existing', content: '<p>dup</p>' },
    ]);
    sinon.stub(noteRepository, 'runInTransaction').callsFake(async (fn) => fn({ trx: true }));
    const insertStub = sinon
      .stub(noteRepository, 'insertChunk')
      .callsFake(async (trx, userId, notes) => notes.map((_, index) => 100 + index));
    sinon.stub(noteRepository, 'findByIdsForUser').callsFake(async (userId, ids) =>
      ids.map((id) => ({ id, user_id: userId, title: 'Fresh', content: '<p>new</p>' })),
    );

    const result = await noteService.importNotes(3, [
      { title: 'Existing', content: '<p>dup</p>' },
      { title: '   ', content: '<p>bad</p>' },
      { title: 'Fresh', content: '<p>new</p>' },
    ]);

    expect(result.imported).to.equal(1);
    expect(result.skipped).to.equal(1);
    expect(result.errors).to.have.length(1);
    expect(insertStub.firstCall.args[2]).to.have.length(1);
    expect(insertStub.firstCall.args[2][0]).to.deep.include({
      title: 'Fresh',
      content: '<p>new</p>',
    });
    expect(insertStub.firstCall.args[2][0].contentHash).to.match(/^[a-f0-9]{64}$/);
    expect(emitted).to.have.length(1);
    expect(emitted[0].event).to.equal('note:created');
    expect(emitted[0].room).to.equal('user:3');
  });

  it('emits realtime events on create, update, trash and permanent delete', async function () {
    const note = { id: 5, user_id: 3, title: 'Live', content: '<p>x</p>' };
    sinon.stub(noteRepository, 'create').resolves(note);
    sinon.stub(noteRepository, 'findById').resolves(note);
    sinon.stub(noteRepository, 'findByIdForUser').resolves({ ...note, deleted_at: new Date() });
    sinon.stub(noteRepository, 'updateForUser').resolves({ ...note, title: 'Live 2' });
    sinon.stub(noteRepository, 'softDeleteForUser').resolves(1);
    sinon.stub(noteRepository, 'deleteForUser').resolves(1);

    await noteService.create(3, { title: 'Live', content: '<p>x</p>' });
    await noteService.update(3, 5, { title: 'Live 2' });
    await noteService.remove(3, 5);
    await noteService.permanentRemove(3, 5);

    expect(emitted.map((entry) => entry.event)).to.deep.equal([
      'note:created',
      'note:updated',
      'note:updated',
      'note:deleted',
    ]);
  });
});
