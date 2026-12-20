import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

function fakeMp3() {
  return Buffer.concat([Buffer.from('ID3'), Buffer.alloc(64, 1)]);
}

describe('audio transcripts', function () {
  before(async function () { await migrateLatest(); });
  beforeEach(async function () { await truncateAll(); });

  it('stores searchable transcripts with timestamps/speakers and supports manual editing', async function () {
    const { token } = await createUserAndToken(app);
    const note = (await request(app).post('/api/notes').set(authHeader(token)).send({ title: 'Lecture audio', content: '<p>notes</p>' })).body.data.note;
    const upload = await request(app)
      .post(`/api/notes/${note.id}/files`)
      .set(authHeader(token))
      .attach('file', fakeMp3(), { filename: 'lecture.mp3', contentType: 'audio/mpeg' });
    expect(upload.status).to.equal(201);
    const attachment = upload.body.data.attachment;

    const created = await request(app)
      .post('/api/transcripts')
      .set(authHeader(token))
      .send({
        attachment_id: attachment.id,
        title: 'Week 4 lecture',
        language: 'en',
        content: 'Photosynthesis converts light energy into chemical energy.',
        segments: [
          { start: 0, end: 5.5, speaker: 'Dr. Ali', text: 'Photosynthesis converts light energy.' },
          { start: 5.5, end: 12, speaker: 'Student', text: 'Into chemical energy.' },
        ],
        duration_seconds: 12,
      });
    expect(created.status).to.equal(201);
    expect(created.body.data.created).to.equal(true);
    const transcript = created.body.data.transcript;
    expect(transcript.segments).to.have.length(2);
    expect(transcript.segments[0]).to.include({ speaker: 'Dr. Ali', start: 0, end: 5.5 });

    const updated = await request(app)
      .patch(`/api/transcripts/${transcript.id}`)
      .set(authHeader(token))
      .send({ language: 'ur', segments: [{ start: 0, end: 3, speaker: 'Ali', text: 'روشنی' }] });
    expect(updated.status).to.equal(200);
    expect(updated.body.data.transcript.language).to.equal('ur');
    expect(updated.body.data.transcript.segments[0].text).to.equal('روشنی');

    const searched = await request(app).get('/api/transcripts?q=Photosynthesis').set(authHeader(token));
    expect(searched.status).to.equal(200);
    expect(searched.body.data.transcripts).to.have.length(1);
    const byAttachment = await request(app).get(`/api/transcripts/attachment/${attachment.id}`).set(authHeader(token));
    expect(byAttachment.body.data.transcript.id).to.equal(transcript.id);

    const providers = await request(app).get('/api/transcripts/providers').set(authHeader(token));
    expect(providers.status).to.equal(200);
    expect(providers.body.data.provider.provider).to.be.a('string');
    expect(providers.body.data.provider.available).to.equal(false);
    const failed = await request(app).post(`/api/transcripts/${transcript.id}/transcribe`).set(authHeader(token)).send({});
    expect(failed.status).to.equal(503);
    expect(failed.body.error.code).to.equal('TRANSCRIPTION_UNAVAILABLE');
  });

  it('isolates transcripts and audio attachments between users', async function () {
    const owner = await createUserAndToken(app);
    const other = await createUserAndToken(app);
    const note = (await request(app).post('/api/notes').set(authHeader(owner.token)).send({ title: 'Private audio', content: '<p>x</p>' })).body.data.note;
    const attachment = (await request(app).post(`/api/notes/${note.id}/files`).set(authHeader(owner.token)).attach('file', fakeMp3(), { filename: 'private.mp3', contentType: 'audio/mpeg' })).body.data.attachment;
    const transcript = (await request(app).post('/api/transcripts').set(authHeader(owner.token)).send({ attachment_id: attachment.id, content: 'secret words' })).body.data.transcript;
    expect((await request(app).get('/api/transcripts').set(authHeader(other.token))).body.data.transcripts).to.have.length(0);
    expect((await request(app).get(`/api/transcripts/attachment/${attachment.id}`).set(authHeader(other.token))).status).to.equal(404);
    expect((await request(app).patch(`/api/transcripts/${transcript.id}`).set(authHeader(other.token)).send({ content: 'hijack' })).status).to.equal(404);
    expect((await request(app).post('/api/transcripts').set(authHeader(other.token)).send({ attachment_id: attachment.id, content: 'x' })).status).to.equal(404);
  });
});
