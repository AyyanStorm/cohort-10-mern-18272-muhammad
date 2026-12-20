import { expect } from 'chai';
import request from 'supertest';
import { PDFDocument, StandardFonts } from 'pdf-lib';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

function audioBuffer() {
  return Buffer.from('ID3' + '\0'.repeat(40) + 'fake-audio-data', 'binary');
}

describe('document, OCR text and transcript search', function () {
  before(async function () { await migrateLatest(); });
  beforeEach(async function () { await truncateAll(); });

  it('searches extracted document text and transcript content and includes them in universal search', async function () {
    const { token } = await createUserAndToken(app);
    const note = await request(app).post('/api/notes').set(authHeader(token)).send({ title: 'Research note', content: '<p>Doc search fixture</p>' }).expect(201);
    const noteId = note.body.data.note.id;
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const page = pdf.addPage([300, 200]);
    page.drawText('Quarterly nebula report', { x: 20, y: 150, size: 14, font });
    const pdfBuffer = Buffer.from(await pdf.save());
    const uploaded = await request(app).post(`/api/notes/${noteId}/files`).set(authHeader(token)).attach('file', pdfBuffer, { filename: 'nebula-report.pdf', contentType: 'application/pdf' }).expect(201);
    const attachmentId = uploaded.body.data.attachment.id;
    const extracted = await request(app).post(`/api/files/${attachmentId}/extract`).set(authHeader(token)).send({}).expect(200);
    expect(extracted.body.data.text.content).to.include('nebula report');

    const audio = await request(app).post(`/api/notes/${noteId}/files`).set(authHeader(token)).attach('file', audioBuffer(), { filename: 'meeting.mp3', contentType: 'audio/mpeg' }).expect(201);
    const transcript = await request(app).post('/api/transcripts').set(authHeader(token)).send({ attachment_id: audio.body.data.attachment.id, language: 'eng', content: 'We discussed the quarterly nebula roadmap with engineering.', segments: [{ start: 0, end: 4, speaker: 'Speaker 1', text: 'We discussed the quarterly nebula roadmap with engineering.' }] }).expect(201);
    expect(transcript.body.data.transcript.id).to.be.a('number');

    const docs = await request(app).get('/api/searches/documents?q=nebula').set(authHeader(token)).expect(200);
    expect(docs.body.data.documents).to.have.length(1);
    expect(docs.body.data.documents[0]).to.include({ attachmentId, noteId, title: 'nebula-report.pdf' });
    expect(docs.body.data.documents[0].snippet).to.include('nebula report');
    expect(docs.body.data.transcripts).to.have.length(1);
    expect(docs.body.data.transcripts[0].snippet).to.include('nebula roadmap');

    const onlyTranscripts = await request(app).get('/api/searches/documents?q=nebula&kind=transcript').set(authHeader(token)).expect(200);
    expect(onlyTranscripts.body.data.documents).to.have.length(0);
    expect(onlyTranscripts.body.data.transcripts).to.have.length(1);
    const onlyDocs = await request(app).get('/api/searches/documents?q=nebula&kind=document').set(authHeader(token)).expect(200);
    expect(onlyDocs.body.data.documents).to.have.length(1);
    expect(onlyDocs.body.data.transcripts).to.have.length(0);

    const universal = await request(app).get('/api/searches/universal?q=nebula').set(authHeader(token)).expect(200);
    expect(universal.body.data.results.documents).to.have.length(1);
    expect(universal.body.data.results.transcripts).to.have.length(1);

    const other = await createUserAndToken(app);
    const isolated = await request(app).get('/api/searches/documents?q=nebula').set(authHeader(other.token)).expect(200);
    expect(isolated.body.data.documents).to.have.length(0);
    expect(isolated.body.data.transcripts).to.have.length(0);
  });
});
