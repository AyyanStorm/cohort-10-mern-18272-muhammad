import { rm } from 'node:fs/promises';

import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import env from '../../src/config/env.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import db, { migrateLatest, truncateAll } from '../helpers/db.js';

// 1×1 transparent PNG.
const PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

async function createNote(token, title = 'With images') {
  const response = await request(app)
    .post('/api/notes')
    .set(authHeader(token))
    .send({ title, content: '<p>body</p>' });
  return response.body.data.note;
}

function uploadImage(token, noteId, buffer, options) {
  return request(app)
    .post(`/api/notes/${noteId}/attachments`)
    .set(authHeader(token))
    .attach('image', buffer, options);
}

describe('note image attachments', function () {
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

  after(async function () {
    await rm(env.uploadDir, { recursive: true, force: true });
  });

  it('lets the owner upload and fetch their image, and keeps it inline in note content', async function () {
    const note = await createNote(owner.token);

    const upload = await uploadImage(owner.token, note.id, PNG_BUFFER, {
      filename: 'pixel.png',
      contentType: 'image/png',
    });

    expect(upload.status).to.equal(201);
    const attachment = upload.body.data.attachment;
    expect(attachment.url).to.match(/^\/api\/attachments\/\d+$/);
    expect(attachment.mimeType).to.equal('image/png');
    expect(attachment.sizeBytes).to.equal(PNG_BUFFER.length);

    const fetched = await request(app).get(attachment.url).set(authHeader(owner.token)).buffer(true);
    expect(fetched.status).to.equal(200);
    expect(fetched.headers['content-type']).to.match(/^image\/png/);
    expect(fetched.headers['x-content-type-options']).to.equal('nosniff');
    expect(Buffer.compare(Buffer.from(fetched.body), PNG_BUFFER)).to.equal(0);

    // Saving a note with an attachment <img> keeps the tag; foreign image URLs are stripped.
    const saved = await request(app)
      .put(`/api/notes/${note.id}`)
      .set(authHeader(owner.token))
      .send({
        content: `<p>pic</p><img src="${attachment.url}" alt="pixel"><img src="https://evil.test/x.png">`,
      });
    expect(saved.status).to.equal(200);
    expect(saved.body.data.note.content).to.include(`src="${attachment.url}"`);
    expect(saved.body.data.note.content).to.not.include('evil.test');
  });

  it('gives another user 404 when fetching the attachment', async function () {
    const note = await createNote(owner.token);
    const upload = await uploadImage(owner.token, note.id, PNG_BUFFER, {
      filename: 'pixel.png',
      contentType: 'image/png',
    });
    const { url } = upload.body.data.attachment;

    const foreign = await request(app).get(url).set(authHeader(other.token));
    expect(foreign.status).to.equal(404);
    expect(foreign.body.error.code).to.equal('ATTACHMENT_NOT_FOUND');

    const anonymous = await request(app).get(url);
    expect(anonymous.status).to.equal(401);
  });

  it('returns 415 for a disallowed MIME type', async function () {
    const note = await createNote(owner.token);

    const gif = await uploadImage(owner.token, note.id, Buffer.from('GIF89a-fake'), {
      filename: 'anim.gif',
      contentType: 'image/gif',
    });
    expect(gif.status).to.equal(415);
    expect(gif.body.error.code).to.equal('UNSUPPORTED_MEDIA_TYPE');

    // Claiming image/png does not help if the bytes are not actually a PNG.
    const spoofed = await uploadImage(owner.token, note.id, Buffer.from('not really a png'), {
      filename: 'fake.png',
      contentType: 'image/png',
    });
    expect(spoofed.status).to.equal(415);

    const rows = await db('note_attachments').count({ count: '*' }).first();
    expect(Number(rows.count)).to.equal(0);
  });

  it('returns 413 when the image is larger than 5 MB', async function () {
    const note = await createNote(owner.token);
    const tooBig = Buffer.alloc(5 * 1024 * 1024 + 1, 0);
    PNG_BUFFER.copy(tooBig, 0);

    const response = await uploadImage(owner.token, note.id, tooBig, {
      filename: 'huge.png',
      contentType: 'image/png',
    });

    expect(response.status).to.equal(413);
    expect(response.body.error.code).to.equal('FILE_TOO_LARGE');
  });

  it('does not let a user attach an image to someone else’s note', async function () {
    const note = await createNote(owner.token);
    const response = await uploadImage(other.token, note.id, PNG_BUFFER, {
      filename: 'pixel.png',
      contentType: 'image/png',
    });
    expect(response.status).to.equal(404);
  });
});
