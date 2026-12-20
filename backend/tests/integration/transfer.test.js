import { expect } from 'chai';
import request from 'supertest';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts } from 'pdf-lib';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

describe('workspace export/import ecosystem', function () {
  before(async function () { await migrateLatest(); });
  beforeEach(async function () { await truncateAll(); });

  it('exports a full workspace zip and imports it for another user with dedupe and preview', async function () {
    const owner = await createUserAndToken(app);
    const note = await request(app).post('/api/notes').set(authHeader(owner.token)).send({ title: 'Backup note', content: '<p>Backup body alpha</p>' }).expect(201);
    await request(app).post(`/api/notes/${note.body.data.note.id}/files`).set(authHeader(owner.token)).attach('file', Buffer.from('Backup text file contents'), { filename: 'backup.txt', contentType: 'text/plain' }).expect(201);
    await request(app).post('/api/tasks').set(authHeader(owner.token)).send({ title: 'Backup task', priority: 'high' }).expect(201);

    const exported = await request(app).get('/api/data/export').set(authHeader(owner.token)).buffer(true).parse((res, cb) => { const chunks = []; res.on('data', (chunk) => chunks.push(chunk)); res.on('end', () => cb(null, Buffer.concat(chunks))); });
    expect(exported.status).to.equal(200);
    const zip = await JSZip.loadAsync(exported.body);
    const manifest = JSON.parse(await zip.file('manifest.json').async('string'));
    expect(manifest.format).to.equal('memospace-workspace');
    expect(manifest.summary).to.include({ notes: 1, tasks: 1, attachments: 1 });

    const recipient = await createUserAndToken(app);
    const preview = await request(app).post('/api/data/import/preview').set(authHeader(recipient.token)).attach('file', exported.body, { filename: 'backup.zip', contentType: 'application/zip' });
    expect(preview.status).to.equal(200);
    expect(preview.body.data.source).to.equal('memospace-backup');
    expect(preview.body.data.summary).to.include({ notes: 1, tasks: 1, attachments: 1, duplicates: 0 });

    const applied = await request(app).post('/api/data/import/apply').set(authHeader(recipient.token)).attach('file', exported.body, { filename: 'backup.zip', contentType: 'application/zip' });
    expect(applied.status).to.equal(201);
    expect(applied.body.data.imported).to.include({ notes: 1, tasks: 1, attachments: 1 });
    const notes = await request(app).get('/api/notes').set(authHeader(recipient.token)).expect(200);
    expect(notes.body.data.notes).to.have.length(1);
    expect(notes.body.data.notes[0].title).to.equal('Backup note');
    const tasks = await request(app).get('/api/tasks').set(authHeader(recipient.token)).expect(200);
    expect(tasks.body.data.tasks).to.have.length(1);
    const duplicatePreview = await request(app).post('/api/data/import/preview').set(authHeader(recipient.token)).attach('file', exported.body, { filename: 'backup.zip', contentType: 'application/zip' });
    expect(duplicatePreview.body.data.summary.duplicates).to.equal(2);
    const secondApply = await request(app).post('/api/data/import/apply').set(authHeader(recipient.token)).attach('file', exported.body, { filename: 'backup.zip', contentType: 'application/zip' });
    expect(secondApply.body.data.skipped).to.include({ notes: 1, tasks: 1 });
    const jobs = await request(app).get('/api/data/import/jobs').set(authHeader(recipient.token)).expect(200);
    expect(jobs.body.data.jobs).to.have.length(2);
  });

  it('previews and imports markdown, docs, enex and notion/obsidian zip formats with OneNote rejected', async function () {
    const { token } = await createUserAndToken(app);
    const md = await request(app).post('/api/data/import/apply').set(authHeader(token)).attach('file', Buffer.from('# Heading\n\nBody text with #tag1'), { filename: 'notes.md', contentType: 'text/markdown' });
    expect(md.status).to.equal(201);
    expect(md.body.data.imported.notes).to.equal(1);

    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const page = pdfDoc.addPage([300, 200]);
    page.drawText('PDF import alpha', { x: 30, y: 150, size: 14, font });
    const pdfBytes = Buffer.from(await pdfDoc.save());
    const pdfPreview = await request(app).post('/api/data/import/preview').set(authHeader(token)).attach('file', pdfBytes, { filename: 'document.pdf', contentType: 'application/pdf' });
    expect(pdfPreview.status).to.equal(200);
    expect(pdfPreview.body.data.summary.notes).to.equal(1);
    expect(pdfPreview.body.data.notes[0].preview).to.include('PDF import alpha');

    const docxZip = new JSZip();
    docxZip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
    docxZip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    docxZip.file('word/document.xml', '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>DOCX import beta</w:t></w:r></w:p></w:body></w:document>');
    const docxBuffer = await docxZip.generateAsync({ type: 'nodebuffer' });
    const docxPreview = await request(app).post('/api/data/import/preview').set(authHeader(token)).attach('file', docxBuffer, { filename: 'memo.docx', contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    expect(docxPreview.status).to.equal(200);
    expect(docxPreview.body.data.notes[0].preview).to.include('DOCX import beta');

    const enex = '<?xml version="1.0"?><en-export><note><title>Evernote one</title><content><![CDATA[<en-note><p>Evernote body</p></en-note>]]></content><tag>evertag</tag></note></en-export>';
    const enexPreview = await request(app).post('/api/data/import/preview').set(authHeader(token)).attach('file', Buffer.from(enex), { filename: 'notes.enex', contentType: 'application/xml' });
    expect(enexPreview.status).to.equal(200);
    expect(enexPreview.body.data.source).to.equal('evernote');
    expect(enexPreview.body.data.notes[0].title).to.equal('Evernote one');

    const notionZip = new JSZip();
    notionZip.file('Notion Export/Project plan abcdef0123456789abcdef0123456789.md', '# Project plan\n\nDetails here');
    const notionBuffer = await notionZip.generateAsync({ type: 'nodebuffer' });
    const notionPreview = await request(app).post('/api/data/import/preview').set(authHeader(token)).attach('file', notionBuffer, { filename: 'notion-export.zip', contentType: 'application/zip' });
    expect(notionPreview.status).to.equal(200);
    expect(notionPreview.body.data.source).to.equal('notion');
    expect(notionPreview.body.data.notes[0].title).to.equal('Project plan');

    const rejection = await request(app).post('/api/data/import/preview').set(authHeader(token)).attach('file', Buffer.from('binary'), { filename: 'notebook.one', contentType: 'application/octet-stream' });
    expect(rejection.status).to.equal(400);
    expect(rejection.body.error.code).to.equal('ONENOTE_UNSUPPORTED');
  });
});
