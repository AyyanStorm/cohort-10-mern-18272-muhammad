import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

function binaryParser(res, callback) {
  res.setEncoding('binary');
  let data = '';
  res.on('data', (chunk) => {
    data += chunk;
  });
  res.on('end', () => callback(null, Buffer.from(data, 'binary')));
}

describe('note templates, private lock and DOCX export', function () {
  this.timeout(25000);
  let owner;
  let stranger;

  before(async () => {
    await migrateLatest();
  });

  beforeEach(async () => {
    await truncateAll();
    owner = await createUserAndToken(app);
    stranger = await createUserAndToken(app, { email: 'stranger@example.com' });
  });

  async function createNote(body = {}) {
    const response = await request(app)
      .post('/api/notes')
      .set(authHeader(owner.token))
      .send({
        title: 'Quarterly plan',
        content: '<h2>Goals</h2><p>Ship <strong>fast</strong></p><script>alert(1)</script>',
        ...body,
      });
    expect(response.status).to.equal(201);
    return response.body.data.note;
  }

  it('creates, lists, updates and deletes user templates with ownership', async () => {
    const created = await request(app)
      .post('/api/templates')
      .set(authHeader(owner.token))
      .send({
        name: 'Weekly review',
        title: 'Week {{date}}',
        content: '<p>Wins</p><script>bad()</script>',
      });
    expect(created.status).to.equal(201);
    const template = created.body.data.template;
    expect(template.name).to.equal('Weekly review');
    expect(template.content).to.include('<p>Wins</p>');
    expect(template.content).to.not.include('<script>');

    const list = await request(app).get('/api/templates').set(authHeader(owner.token));
    expect(list.status).to.equal(200);
    expect(list.body.data.templates.map((t) => t.name)).to.include('Weekly review');

    const strangerList = await request(app).get('/api/templates').set(authHeader(stranger.token));
    expect(strangerList.body.data.templates).to.have.length(0);

    const updated = await request(app)
      .put(`/api/templates/${template.id}`)
      .set(authHeader(owner.token))
      .send({ name: 'Daily review', title: 'Today', content: '<p>Plan</p>' });
    expect(updated.status).to.equal(200);
    expect(updated.body.data.template.name).to.equal('Daily review');

    const strangerUpdate = await request(app)
      .put(`/api/templates/${template.id}`)
      .set(authHeader(stranger.token))
      .send({ name: 'Stolen', title: '', content: '' });
    expect(strangerUpdate.status).to.equal(404);

    const invalid = await request(app)
      .post('/api/templates')
      .set(authHeader(owner.token))
      .send({ name: '', content: '' });
    expect(invalid.status).to.equal(400);

    const removed = await request(app)
      .delete(`/api/templates/${template.id}`)
      .set(authHeader(owner.token));
    expect(removed.status).to.equal(204);
    const after = await request(app).get('/api/templates').set(authHeader(owner.token));
    expect(after.body.data.templates).to.have.length(0);
  });

  it('locks a note, hides its body, blocks edits, and unlocks with the right password', async () => {
    const note = await createNote();

    const locked = await request(app)
      .post(`/api/notes/${note.id}/lock`)
      .set(authHeader(owner.token))
      .send({ password: 'secret123' });
    expect(locked.status).to.equal(200);
    expect(locked.body.data.note.locked).to.equal(true);
    expect(locked.body.data.note.content).to.equal('');
    expect(JSON.stringify(locked.body)).to.not.include('lock_password_hash');

    const fetched = await request(app).get(`/api/notes/${note.id}`).set(authHeader(owner.token));
    expect(fetched.body.data.note.locked).to.equal(true);
    expect(fetched.body.data.note.content).to.equal('');

    const listed = await request(app).get('/api/notes').set(authHeader(owner.token));
    const row = listed.body.data.notes.find((item) => item.id === note.id);
    expect(row.locked).to.equal(true);
    expect(row.content).to.equal('');

    const blocked = await request(app)
      .put(`/api/notes/${note.id}`)
      .set(authHeader(owner.token))
      .send({ content: '<p>Changed</p>' });
    expect(blocked.status).to.equal(423);
    expect(blocked.body.error?.code || blocked.body.code).to.be.ok;

    const wrong = await request(app)
      .post(`/api/notes/${note.id}/unlock`)
      .set(authHeader(owner.token))
      .send({ password: 'wrong-password' });
    expect(wrong.status).to.equal(401);

    const strangerUnlock = await request(app)
      .post(`/api/notes/${note.id}/unlock`)
      .set(authHeader(stranger.token))
      .send({ password: 'secret123' });
    expect(strangerUnlock.status).to.equal(403);

    const unlocked = await request(app)
      .post(`/api/notes/${note.id}/unlock`)
      .set(authHeader(owner.token))
      .send({ password: 'secret123' });
    expect(unlocked.status).to.equal(200);
    expect(unlocked.body.data.note.locked).to.equal(false);
    expect(unlocked.body.data.note.content).to.include('Ship');

    const editable = await request(app)
      .put(`/api/notes/${note.id}`)
      .set(authHeader(owner.token))
      .send({ content: '<p>Changed after unlock</p>' });
    expect(editable.status).to.equal(200);
    expect(editable.body.data.note.content).to.include('Changed after unlock');

    const notLocked = await request(app)
      .post(`/api/notes/${note.id}/unlock`)
      .set(authHeader(owner.token))
      .send({ password: 'secret123' });
    expect(notLocked.status).to.equal(400);
  });

  it('exports a valid DOCX document and blocks locked/cross-user exports', async () => {
    const note = await createNote();

    const exported = await request(app)
      .get(`/api/notes/${note.id}/export/docx`)
      .set(authHeader(owner.token))
      .buffer(true)
      .parse(binaryParser);
    expect(exported.status).to.equal(200);
    expect(exported.headers['content-type']).to.include(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    expect(exported.headers['content-disposition']).to.include('.docx');
    expect(Buffer.isBuffer(exported.body)).to.equal(true);
    expect(exported.body.subarray(0, 2).toString('ascii')).to.equal('PK');
    const xml = exported.body.toString('utf8');
    expect(xml).to.include('word/document.xml');
    expect(xml).to.include('[Content_Types].xml');
    expect(xml).to.include('Quarterly plan');
    expect(xml).to.include('Ship fast');

    const strangerExport = await request(app)
      .get(`/api/notes/${note.id}/export/docx`)
      .set(authHeader(stranger.token));
    expect(strangerExport.status).to.equal(403);

    await request(app)
      .post(`/api/notes/${note.id}/lock`)
      .set(authHeader(owner.token))
      .send({ password: 'secret123' })
      .expect(200);
    const lockedExport = await request(app)
      .get(`/api/notes/${note.id}/export/docx`)
      .set(authHeader(owner.token));
    expect(lockedExport.status).to.equal(423);
  });
});
