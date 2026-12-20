import { expect } from 'chai';
import request from 'supertest';

import app from '../../src/app.js';
import { authHeader, createUserAndToken } from '../helpers/auth.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

describe('web clipping and capture tokens', function () {
  before(async function () { await migrateLatest(); });
  beforeEach(async function () { await truncateAll(); });

  it('creates hashed scoped tokens, captures clips to notes/inbox and manages highlights', async function () {
    const { token } = await createUserAndToken(app);
    const createdToken = await request(app).post('/api/capture/tokens').set(authHeader(token)).send({ name: 'Chrome test' });
    expect(createdToken.status).to.equal(201);
    const rawToken = createdToken.body.data.rawToken;
    expect(rawToken).to.match(/^ms_cap_[a-f0-9]+$/);
    const listTokens = await request(app).get('/api/capture/tokens').set(authHeader(token));
    expect(listTokens.status).to.equal(200);
    expect(listTokens.body.data.tokens[0].name).to.equal('Chrome test');
    expect(listTokens.body.data.tokens[0].rawToken).to.equal(undefined);

    const capture = await request(app)
      .post('/api/capture')
      .set('Authorization', `Bearer ${rawToken}`)
      .send({
        type: 'article',
        title: 'Clipped article',
        url: 'https://example.com/post',
        excerpt: 'A useful quote',
        text: 'Full article body with unique word zephyr.',
        destination: 'note',
        metadata: { site: 'Example' },
      });
    expect(capture.status).to.equal(201);
    const clip = capture.body.data.clip;
    expect(clip.noteId).to.be.a('number');
    expect(clip.excerpt).to.equal('A useful quote');

    const note = await request(app).get(`/api/notes/${clip.noteId}`).set(authHeader(token));
    expect(note.status).to.equal(200);
    expect(note.body.data.note.title).to.equal('Clipped article');
    expect(note.body.data.note.content).to.include('Full article body with unique word zephyr.');

    const inboxCapture = await request(app)
      .post('/api/capture')
      .set('Authorization', `Bearer ${rawToken}`)
      .send({ type: 'selection', title: 'Inbox clip', url: 'https://example.com/page', selection: 'Selected text', destination: 'inbox' });
    expect(inboxCapture.status).to.equal(201);
    expect(inboxCapture.body.data.clip.inboxItemId).to.be.a('number');

    const items = await request(app).get('/api/capture/items?q=zephyr').set('Authorization', `Bearer ${rawToken}`);
    expect(items.status).to.equal(200);
    expect(items.body.data.items).to.have.length(1);
    const updated = await request(app).patch(`/api/capture/items/${clip.id}`).set('Authorization', `Bearer ${rawToken}`).send({ bookmarked: true, highlights: ['unique word zephyr'] });
    expect(updated.status).to.equal(200);
    expect(updated.body.data.clip).to.include({ bookmarked: true });
    expect(updated.body.data.clip.highlights).to.eql(['unique word zephyr']);
    const bookmarked = await request(app).get('/api/capture/items?bookmarked=true').set('Authorization', `Bearer ${rawToken}`);
    expect(bookmarked.body.data.items).to.have.length(1);

    const jwtOnManage = await request(app).get('/api/capture/tokens').set('Authorization', `Bearer ${rawToken}`);
    expect(jwtOnManage.status).to.equal(403);
    const invalid = await request(app).get('/api/capture/items').set('Authorization', 'Bearer ms_cap_bogus');
    expect(invalid.status).to.equal(401);

    await request(app).delete(`/api/capture/tokens/${createdToken.body.data.token.id}`).set(authHeader(token)).expect(200);
    const revoked = await request(app).get('/api/capture/items').set('Authorization', `Bearer ${rawToken}`);
    expect(revoked.status).to.equal(401);
  });

  it('isolates clips and tokens between users', async function () {
    const owner = await createUserAndToken(app);
    const other = await createUserAndToken(app);
    const rawOwner = (await request(app).post('/api/capture/tokens').set(authHeader(owner.token)).send({ name: 'Owner token' })).body.data.rawToken;
    const clip = (await request(app).post('/api/capture').set('Authorization', `Bearer ${rawOwner}`).send({ type: 'page', title: 'Owner page', url: 'https://example.com/private', destination: 'inbox' })).body.data.clip;
    const otherRaw = (await request(app).post('/api/capture/tokens').set(authHeader(other.token)).send({ name: 'Other token' })).body.data.rawToken;
    expect((await request(app).get('/api/capture/items').set('Authorization', `Bearer ${otherRaw}`)).body.data.items).to.have.length(0);
    expect((await request(app).patch(`/api/capture/items/${clip.id}`).set('Authorization', `Bearer ${otherRaw}`).send({ bookmarked: true })).status).to.equal(404);
    expect((await request(app).delete(`/api/capture/items/${clip.id}`).set('Authorization', `Bearer ${otherRaw}`)).status).to.equal(404);
    expect((await request(app).get('/api/capture/tokens').set(authHeader(other.token))).body.data.tokens).to.have.length(1);
  });
});
