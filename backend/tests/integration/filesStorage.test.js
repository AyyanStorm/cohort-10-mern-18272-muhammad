import { existsSync } from 'node:fs';
import path from 'node:path';

import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import env from '../../src/config/env.js';
import { createLocalStorageProvider } from '../../src/storage/localStorageProvider.js';
import { createStorageProvider } from '../../src/storage/index.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import db, { migrateLatest, truncateAll } from '../helpers/db.js';

async function createNote(token, title = 'With files') {
  const response = await request(app)
    .post('/api/notes')
    .set(authHeader(token))
    .send({ title, content: '<p>body</p>' });
  return response.body.data.note;
}

describe('general note file attachments and storage provider', function () {
  this.timeout(20000);

  let owner;
  let other;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    owner = await createUserAndToken(app);
    other = await createUserAndToken(app);
  });

  it('accepts the local provider and rejects unknown providers', async function () {
    const provider = createStorageProvider('local');
    expect(provider.name).to.equal('local');
    expect(typeof provider.save).to.equal('function');
    expect(() => createStorageProvider('does-not-exist')).to.throw(/Unsupported STORAGE_PROVIDER/);

    const tempProvider = createLocalStorageProvider(path.join(env.uploadDir, 'provider-test'));
    const saved = await tempProvider.save(Buffer.from('hello'), { extension: '.txt' });
    expect(saved.key.endsWith('.txt')).to.equal(true);
    expect(existsSync(tempProvider.absolutePath(saved.key))).to.equal(true);
    await tempProvider.remove(saved.key);
    expect(existsSync(tempProvider.absolutePath(saved.key))).to.equal(false);
  });

  it('uploads, lists, downloads and deletes a PDF file for the note owner', async function () {
    const note = await createNote(owner.token);
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');

    const upload = await request(app)
      .post(`/api/notes/${note.id}/files`)
      .set(authHeader(owner.token))
      .attach('file', pdf, { filename: 'report.pdf', contentType: 'application/pdf' });
    expect(upload.status).to.equal(201);
    const attachment = upload.body.data.attachment;
    expect(attachment.category).to.equal('pdf');
    expect(attachment.name).to.equal('report.pdf');
    expect(attachment.mimeType).to.equal('application/pdf');
    expect(attachment.url).to.equal(`/api/attachments/${attachment.id}`);

    const list = await request(app)
      .get(`/api/notes/${note.id}/attachments`)
      .set(authHeader(owner.token));
    expect(list.status).to.equal(200);
    expect(list.body.data.attachments.map((item) => item.id)).to.include(attachment.id);

    const fileRow = await db('note_attachments').where({ id: attachment.id }).first();
    const storedPath = path.join(env.uploadDir, path.basename(fileRow.file_path));
    expect(existsSync(storedPath)).to.equal(true);

    const download = await request(app)
      .get(`/api/attachments/${attachment.id}`)
      .set(authHeader(owner.token));
    expect(download.status).to.equal(200);
    expect(download.headers['content-disposition']).to.match(/^attachment;/);
    expect(download.headers['content-disposition']).to.include('report.pdf');
    expect(Buffer.compare(download.body, pdf)).to.equal(0);

    const remove = await request(app)
      .delete(`/api/notes/${note.id}/files/${attachment.id}`)
      .set(authHeader(owner.token));
    expect(remove.status).to.equal(204);
    expect(existsSync(storedPath)).to.equal(false);

    const after = await request(app)
      .get(`/api/notes/${note.id}/attachments`)
      .set(authHeader(owner.token));
    expect(after.body.data.attachments).to.have.length(0);
  });

  it('accepts text files and rejects spoofed signatures or unsupported MIME types', async function () {
    const note = await createNote(owner.token);
    const txt = Buffer.from('plain notes file\nline two\n');

    const ok = await request(app)
      .post(`/api/notes/${note.id}/files`)
      .set(authHeader(owner.token))
      .attach('file', txt, { filename: 'notes.txt', contentType: 'text/plain' });
    expect(ok.status).to.equal(201);
    expect(ok.body.data.attachment.category).to.equal('text');

    const spoofed = await request(app)
      .post(`/api/notes/${note.id}/files`)
      .set(authHeader(owner.token))
      .attach('file', Buffer.from('not really a pdf'), {
        filename: 'fake.pdf',
        contentType: 'application/pdf',
      });
    expect(spoofed.status).to.equal(415);

    const binaryText = await request(app)
      .post(`/api/notes/${note.id}/files`)
      .set(authHeader(owner.token))
      .attach('file', Buffer.from([0x00, 0x01, 0x02, 0x03]), {
        filename: 'fake.txt',
        contentType: 'text/plain',
      });
    expect(binaryText.status).to.equal(415);

    const unsupported = await request(app)
      .post(`/api/notes/${note.id}/files`)
      .set(authHeader(owner.token))
      .attach('file', Buffer.from('MZ fake exe'), {
        filename: 'tool.exe',
        contentType: 'application/x-msdownload',
      });
    expect(unsupported.status).to.equal(415);
  });

  it("does not let another user list, read or delete someone else's files", async function () {
    const note = await createNote(owner.token);
    const upload = await request(app)
      .post(`/api/notes/${note.id}/files`)
      .set(authHeader(owner.token))
      .attach('file', Buffer.from('%PDF-1.4 test'), {
        filename: 'private.pdf',
        contentType: 'application/pdf',
      });
    expect(upload.status).to.equal(201);
    const attachmentId = upload.body.data.attachment.id;

    const list = await request(app)
      .get(`/api/notes/${note.id}/attachments`)
      .set(authHeader(other.token));
    expect(list.status).to.equal(404);

    const download = await request(app)
      .get(`/api/attachments/${attachmentId}`)
      .set(authHeader(other.token));
    expect(download.status).to.equal(404);

    const remove = await request(app)
      .delete(`/api/notes/${note.id}/files/${attachmentId}`)
      .set(authHeader(other.token));
    expect(remove.status).to.equal(404);

    const stillThere = await request(app)
      .get(`/api/attachments/${attachmentId}`)
      .set(authHeader(owner.token));
    expect(stillThere.status).to.equal(200);
  });

  it('keeps the legacy image attachment endpoint working alongside general files', async function () {
    const note = await createNote(owner.token);
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    const upload = await request(app)
      .post(`/api/notes/${note.id}/attachments`)
      .set(authHeader(owner.token))
      .attach('image', png, { filename: 'pixel.png', contentType: 'image/png' });
    expect(upload.status).to.equal(201);
    expect(upload.body.data.attachment.category).to.equal('image');
    expect(upload.body.data.attachment.url).to.equal(`/api/attachments/${upload.body.data.attachment.id}`);
  });
});
