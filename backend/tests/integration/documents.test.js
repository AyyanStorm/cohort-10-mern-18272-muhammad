import { expect } from 'chai';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

async function makePdf(label, pages = 1) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let index = 0; index < pages; index += 1) {
    const page = doc.addPage([300, 400]);
    page.drawText(`${label} page ${index + 1}`, { x: 30, y: 340, size: 16, font });
  }
  return Buffer.from(await doc.save());
}

describe('PDF and file management', function () {
  before(async function () { await migrateLatest(); });
  beforeEach(async function () { await truncateAll(); });

  it('lists, extracts text, annotates and versions uploaded files', async function () {
    const { token } = await createUserAndToken(app);
    const note = (await request(app).post('/api/notes').set(authHeader(token)).send({ title: 'Docs note', content: '<p>x</p>' })).body.data.note;
    const upload = await request(app)
      .post(`/api/notes/${note.id}/files`)
      .set(authHeader(token))
      .attach('file', await makePdf('Hello PDF'), { filename: 'sample.pdf', contentType: 'application/pdf' });
    expect(upload.status).to.equal(201);
    const attachment = upload.body.data.attachment;

    const list = await request(app).get('/api/files?category=pdf&search=sample').set(authHeader(token));
    expect(list.status).to.equal(200);
    expect(list.body.data.files.map((file) => file.id)).to.eql([attachment.id]);
    expect(list.body.data.files[0].noteTitle).to.equal('Docs note');

    const extracted = await request(app)
      .post(`/api/files/${attachment.id}/extract`)
      .set(authHeader(token))
      .send({ ocr: false });
    expect(extracted.status).to.equal(200);
    expect(extracted.body.data.text.content).to.include('Hello PDF page 1');
    expect(extracted.body.data.text.pageCount).to.equal(1);
    const stored = await request(app).get(`/api/files/${attachment.id}/text`).set(authHeader(token));
    expect(stored.body.data.text.source).to.equal('pdf');

    const annotation = await request(app)
      .post(`/api/files/${attachment.id}/annotations`)
      .set(authHeader(token))
      .send({ page: 1, type: 'highlight', color: 'amber', comment: 'Key point', data: { rect: [0.1, 0.2, 0.5, 0.08] } });
    expect(annotation.status).to.equal(201);
    const annotationId = annotation.body.data.annotation.id;
    const updated = await request(app)
      .patch(`/api/files/${attachment.id}/annotations/${annotationId}`)
      .set(authHeader(token))
      .send({ comment: 'Updated point' });
    expect(updated.body.data.annotation.comment).to.equal('Updated point');
    const annotations = await request(app).get(`/api/files/${attachment.id}/annotations`).set(authHeader(token));
    expect(annotations.body.data.annotations).to.have.length(1);

    const newVersion = await request(app)
      .post(`/api/files/${attachment.id}/versions`)
      .set(authHeader(token))
      .attach('file', await makePdf('Second Version'), { filename: 'sample-v2.pdf', contentType: 'application/pdf' });
    expect(newVersion.status).to.equal(201);
    const versions = await request(app).get(`/api/files/${attachment.id}/versions`).set(authHeader(token));
    expect(versions.body.data.versions).to.have.length(1);
    expect(versions.body.data.versions[0].name).to.equal('sample.pdf');
    const restored = await request(app)
      .post(`/api/files/${attachment.id}/versions/${versions.body.data.versions[0].id}/restore`)
      .set(authHeader(token));
    expect(restored.status).to.equal(200);
    expect(restored.body.data.attachment.name).to.equal('sample.pdf');
  });

  it('merges, splits and rotates PDFs and isolates files between users', async function () {
    const owner = await createUserAndToken(app);
    const other = await createUserAndToken(app);
    const note = (await request(app).post('/api/notes').set(authHeader(owner.token)).send({ title: 'PDF ops', content: '<p>x</p>' })).body.data.note;
    const first = (await request(app).post(`/api/notes/${note.id}/files`).set(authHeader(owner.token)).attach('file', await makePdf('First', 2), { filename: 'first.pdf', contentType: 'application/pdf' })).body.data.attachment;
    const second = (await request(app).post(`/api/notes/${note.id}/files`).set(authHeader(owner.token)).attach('file', await makePdf('Second', 1), { filename: 'second.pdf', contentType: 'application/pdf' })).body.data.attachment;

    const merged = await request(app)
      .post('/api/files/merge')
      .set(authHeader(owner.token))
      .send({ attachment_ids: [first.id, second.id], note_id: note.id, name: 'combined' });
    expect(merged.status).to.equal(201);
    expect(merged.body.data.attachment.name).to.equal('combined.pdf');
    const mergedDoc = await PDFDocument.load((await request(app).get(merged.body.data.attachment.url).set(authHeader(owner.token)).buffer()).body);
    expect(mergedDoc.getPageCount()).to.equal(3);

    const split = await request(app).post(`/api/files/${first.id}/split`).set(authHeader(owner.token)).send({ pages: [1, 2] });
    expect(split.status).to.equal(201);
    expect(split.body.data.attachments).to.have.length(2);
    expect(split.body.data.attachments[0].name).to.equal('first-page-1.pdf');

    const rotated = await request(app).post(`/api/files/${first.id}/rotate`).set(authHeader(owner.token)).send({ angle: 90 });
    expect(rotated.status).to.equal(200);
    const rotatedDoc = await PDFDocument.load((await request(app).get(rotated.body.data.attachment.url).set(authHeader(owner.token)).buffer()).body);
    expect(rotatedDoc.getPage(0).getRotation().angle).to.equal(90);

    expect((await request(app).get('/api/files').set(authHeader(other.token))).body.data.files).to.have.length(0);
    expect((await request(app).get(`/api/files/${first.id}/text`).set(authHeader(other.token))).status).to.equal(404);
    expect((await request(app).post('/api/files/merge').set(authHeader(other.token)).send({ attachment_ids: [first.id, second.id], note_id: note.id })).status).to.equal(404);
  });
});
