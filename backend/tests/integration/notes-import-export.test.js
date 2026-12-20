import { expect } from 'chai';
import sinon from 'sinon';
import request from 'supertest';

import app from '../../src/app.js';
import noteRepository from '../../src/repositories/noteRepository.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import db, { migrateLatest, truncateAll } from '../helpers/db.js';

const TOTAL = 1200;

async function seedNotes(userId, workspaceId, count) {
  const size = 500;
  for (let start = 0; start < count; start += size) {
    const rows = [];
    for (let index = start; index < Math.min(start + size, count); index += 1) {
      rows.push({
        user_id: userId,
        workspace_id: workspaceId,
        title: `Seed ${index}`,
        content: `<p>body ${index}</p>`,
      });
    }
    await db('notes').insert(rows);
  }
}

function importPayload(count) {
  return JSON.stringify({
    version: 1,
    notes: Array.from({ length: count }, (_, index) => ({
      title: `Imported ${index}`,
      content: `<p>imported body ${index}</p>`,
    })),
  });
}

function postImport(token, body) {
  return request(app)
    .post('/api/notes/import')
    .set(authHeader(token))
    .attach('file', Buffer.from(body), { filename: 'notes.json', contentType: 'application/json' });
}

describe('import and export at scale', function () {
  this.timeout(60000);

  let owner;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    owner = await createUserAndToken(app);
  });

  afterEach(function () {
    sinon.restore();
  });

  it('streams an export of 1200 notes as one JSON document', async function () {
    const workspaceResponse = await request(app)
      .get('/api/workspaces')
      .set(authHeader(owner.token));
    const workspaceId = workspaceResponse.body.data.workspaces[0].id;
    await seedNotes(owner.user.id, workspaceId, TOTAL);

    const response = await request(app)
      .get('/api/notes/export')
      .set(authHeader(owner.token))
      .buffer(true);

    expect(response.status).to.equal(200);
    expect(response.headers['content-type']).to.match(/application\/json/);
    expect(response.headers['content-disposition']).to.match(
      /attachment; filename="notes-export-\d{4}-\d{2}-\d{2}\.json"/,
    );
    // Streamed: no Content-Length, chunked transfer instead.
    expect(response.headers['content-length']).to.be.undefined;
    expect(response.headers['transfer-encoding']).to.equal('chunked');

    const parsed = JSON.parse(response.text);
    expect(parsed.version).to.equal(1);
    expect(parsed.exportedAt).to.be.a('string');
    expect(parsed.notes).to.have.length(TOTAL);

    const ids = parsed.notes.map((note) => note.id);
    expect(ids).to.deep.equal([...ids].sort((a, b) => a - b));
    expect(parsed.notes[0]).to.have.all.keys('id', 'title', 'content', 'created_at', 'updated_at');
    expect(parsed.notes[TOTAL - 1].title).to.equal(`Seed ${TOTAL - 1}`);
  });

  it('imports 1200 notes in batches inside one transaction', async function () {
    const response = await postImport(owner.token, importPayload(TOTAL));

    expect(response.status).to.equal(201);
    expect(response.body.data).to.deep.include({ imported: TOTAL, skipped: 0 });
    expect(response.body.data.errors).to.have.length(0);

    const [{ total }] = await db('notes')
      .where({ user_id: owner.user.id })
      .count({ total: 'id' });
    expect(Number(total)).to.equal(TOTAL);

    const hashes = await db('notes')
      .where({ user_id: owner.user.id })
      .whereNotNull('content_hash')
      .count({ total: 'id' });
    expect(Number(hashes[0].total)).to.equal(TOTAL);
  });

  it('rolls back every batch when an insert fails in the middle of the file', async function () {
    const original = noteRepository.insertChunk;
    let calls = 0;
    sinon.stub(noteRepository, 'insertChunk').callsFake(async function (trx, userId, notes) {
      calls += 1;
      if (calls === 2) {
        // Chunk one (500 rows) has already been written inside the transaction.
        throw new Error('malformed note in the middle of the import');
      }
      return original.call(noteRepository, trx, userId, notes);
    });

    const response = await postImport(owner.token, importPayload(TOTAL));

    expect(calls).to.equal(2);
    expect(response.status).to.equal(500);

    const [{ total }] = await db('notes')
      .where({ user_id: owner.user.id })
      .count({ total: 'id' });
    expect(Number(total)).to.equal(0);
  });
});
