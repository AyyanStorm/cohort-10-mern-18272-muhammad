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

  it('exports the notes with metadata', async function () {
    sinon.stub(noteRepository, 'allForUser').resolves([
      { id: 1, user_id: 3, title: 'One', content: '<p>a</p>', created_at: 'c', updated_at: 'u' },
    ]);

    const result = await noteService.exportNotes(3);

    expect(result.version).to.equal(1);
    expect(result.notes).to.have.length(1);
    expect(result.notes[0]).to.deep.include({ id: 1, title: 'One' });
    expect(result.exportedAt).to.be.a('string');
  });

  it('imports new notes, skips duplicates and reports invalid entries', async function () {
    sinon.stub(noteRepository, 'allForUser').resolves([
      { id: 1, user_id: 3, title: 'Existing', content: '<p>dup</p>' },
    ]);
    const insertStub = sinon.stub(noteRepository, 'insertMany').callsFake(async (userId, notes) =>
      notes.map((note, index) => ({ id: 100 + index, user_id: userId, ...note })),
    );

    const result = await noteService.importNotes(3, [
      { title: 'Existing', content: '<p>dup</p>' },
      { title: '   ', content: '<p>bad</p>' },
      { title: 'Fresh', content: '<p>new</p>' },
    ]);

    expect(result.imported).to.equal(1);
    expect(result.skipped).to.equal(1);
    expect(result.errors).to.have.length(1);
    expect(insertStub.firstCall.args[1]).to.deep.equal([{ title: 'Fresh', content: '<p>new</p>' }]);
    expect(emitted).to.have.length(1);
    expect(emitted[0].event).to.equal('note:created');
    expect(emitted[0].room).to.equal('user:3');
  });

  it('emits realtime events on create, update and delete', async function () {
    const note = { id: 5, user_id: 3, title: 'Live', content: '<p>x</p>' };
    sinon.stub(noteRepository, 'create').resolves(note);
    sinon.stub(noteRepository, 'findById').resolves(note);
    sinon.stub(noteRepository, 'updateForUser').resolves({ ...note, title: 'Live 2' });
    sinon.stub(noteRepository, 'deleteForUser').resolves(1);

    await noteService.create(3, { title: 'Live', content: '<p>x</p>' });
    await noteService.update(3, 5, { title: 'Live 2' });
    await noteService.remove(3, 5);

    expect(emitted.map((entry) => entry.event)).to.deep.equal([
      'note:created',
      'note:updated',
      'note:deleted',
    ]);
  });
});
