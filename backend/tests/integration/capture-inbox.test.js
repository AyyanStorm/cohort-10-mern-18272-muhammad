import { expect } from 'chai';
import request from 'supertest';
import { PDFDocument, StandardFonts } from 'pdf-lib';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

describe('capture-to-inbox wiring for files, audio and clips', function () {
  before(async function () { await migrateLatest(); });
  beforeEach(async function () { await truncateAll(); });

  it('sends a PDF from a note to the inbox and organizes it into a new note with the attachment preserved', async function () {
    const { token } = await createUserAndToken(app);
    const note = await request(app).post('/api/notes').set(authHeader(token)).send({ title: 'Source note', content: '<p>Body</p>' }).expect(201);
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const page = pdf.addPage([300, 200]);
    page.drawText('Inbox PDF flow', { x: 20, y: 150, size: 14, font });
    const buffer = Buffer.from(await pdf.save());
    const uploaded = await request(app).post(`/api/notes/${note.body.data.note.id}/files`).set(authHeader(token)).attach('file', buffer, { filename: 'inbox-flow.pdf', contentType: 'application/pdf' }).expect(201);
    const sent = await request(app).post(`/api/files/${uploaded.body.data.attachment.id}/to-inbox`).set(authHeader(token));
    expect(sent.status).to.equal(201);
    const inboxItem = sent.body.data.inboxItem;
    expect(inboxItem).to.include({ type: 'file', title: 'inbox-flow.pdf', status: 'pending' });

    const organized = await request(app).post(`/api/inbox/${inboxItem.id}/organize`).set(authHeader(token)).send({ target: 'note' });
    expect(organized.status).to.equal(200);
    const newNoteId = organized.body.data.target.id;
    const files = await request(app).get(`/api/files?note_id=${newNoteId}`).set(authHeader(token));
    expect(files.status).to.equal(200);
    expect(files.body.data.files).to.have.length(1);
    expect(files.body.data.files[0].name).to.equal('inbox-flow.pdf');
  });

  it('accepts audio uploads into the inbox and organizes them into a note', async function () {
    const { token } = await createUserAndToken(app);
    const audio = Buffer.from('ID3' + '\0'.repeat(40) + 'voice memo', 'binary');
    const uploaded = await request(app).post('/api/inbox/files').set(authHeader(token)).attach('file', audio, { filename: 'voice-note.mp3', contentType: 'audio/mpeg' }).field('title', 'Voice memo').expect(201);
    expect(uploaded.body.data.item).to.include({ type: 'file', title: 'Voice memo', status: 'pending' });
    const organized = await request(app).post(`/api/inbox/${uploaded.body.data.item.id}/organize`).set(authHeader(token)).send({ target: 'note' });
    expect(organized.status).to.equal(200);
    expect(organized.body.data.item.status).to.equal('organized');
  });

  it('captures web clips into inbox items that organizers can turn into notes', async function () {
    const { token } = await createUserAndToken(app);
    const rawToken = (await request(app).post('/api/capture/tokens').set(authHeader(token)).send({ name: 'Inbox clip token' })).body.data.rawToken;
    const capture = await request(app).post('/api/capture').set('Authorization', `Bearer ${rawToken}`).send({ type: 'article', title: 'Inbox clip article', url: 'https://example.com/clip', selection: 'Clipped excerpt', destination: 'inbox' });
    expect(capture.status).to.equal(201);
    const inboxItemId = capture.body.data.inboxItemId;
    const inboxList = await request(app).get('/api/inbox?type=link').set(authHeader(token)).expect(200);
    expect(inboxList.body.data.items.some((item) => item.id === inboxItemId)).to.equal(true);
    const organized = await request(app).post(`/api/inbox/${inboxItemId}/organize`).set(authHeader(token)).send({ target: 'note' }).expect(200);
    const note = await request(app).get(`/api/notes/${organized.body.data.target.id}`).set(authHeader(token)).expect(200);
    expect(note.body.data.note.title).to.equal('Inbox clip article');
  });
});
