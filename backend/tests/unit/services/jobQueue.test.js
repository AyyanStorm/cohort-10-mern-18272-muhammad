import { expect } from 'chai';

import {
  claimNextJob,
  clearHandlers,
  enqueue,
  processJob,
  registerHandler,
  registeredTypes,
  runOnce,
  stopWorker,
} from '../../../src/services/jobQueue.js';

// Minimal stand-in for a knex instance: chainable query builder whose terminal
// calls resolve to whatever the test wired up, and which records every write.
function createFakeDatabase({ nextJob = null } = {}) {
  const calls = { updates: [], inserts: [] };

  const makeQuery = (table) => {
    const query = {
      where: () => query,
      andWhere: () => query,
      orderBy: () => query,
      limit: () => query,
      forUpdate: () => query,
      skipLocked: () => query,
      first: async () => nextJob,
      update: async (patch) => {
        calls.updates.push({ table, patch });
        return 1;
      },
      insert: async (record) => {
        calls.inserts.push({ table, record });
        return [99];
      },
    };
    return query;
  };

  const now = () => new Date('2026-12-12T00:00:00.000Z');

  const trx = (table) => makeQuery(table);
  trx.fn = { now };
  trx.raw = (sql) => ({ raw: sql });

  const database = (table) => makeQuery(table);
  database.fn = { now };
  database.raw = (sql) => ({ raw: sql });
  database.transaction = async (callback) => callback(trx);
  database.calls = calls;

  return database;
}

function createJob(overrides = {}) {
  return { id: 7, type: 'note.enrich', attempts: 1, payload: { noteId: 42 }, ...overrides };
}

describe('jobQueue', function () {
  beforeEach(function () {
    clearHandlers();
  });

  afterEach(async function () {
    await stopWorker();
    clearHandlers();
  });

  describe('enqueue', function () {
    it('inserts a queued job and returns its id', async function () {
      const database = createFakeDatabase();

      const id = await enqueue('note.enrich', { noteId: 42 }, { database });

      expect(id).to.equal(99);
      expect(database.calls.inserts).to.have.lengthOf(1);
      const [{ table, record }] = database.calls.inserts;
      expect(table).to.equal('jobs');
      expect(record).to.include({ type: 'note.enrich', status: 'queued', attempts: 0 });
      expect(JSON.parse(record.payload)).to.deep.equal({ noteId: 42 });
    });

    it('rejects a missing job type', async function () {
      let error;
      try {
        await enqueue('', {}, { database: createFakeDatabase() });
      } catch (caught) {
        error = caught;
      }
      expect(error).to.be.instanceOf(Error);
    });
  });

  describe('claimNextJob', function () {
    it('claims one due job, marks it running and bumps attempts', async function () {
      const database = createFakeDatabase({
        nextJob: {
          id: 7,
          type: 'note.enrich',
          payload: '{"noteId":42}',
          status: 'queued',
          attempts: 0,
          run_after: '2026-12-12T00:00:00.000Z',
        },
      });

      const job = await claimNextJob({ database });

      expect(job).to.include({ id: 7, type: 'note.enrich', status: 'running', attempts: 1 });
      expect(job.payload).to.deep.equal({ noteId: 42 });
      expect(database.calls.updates).to.have.lengthOf(1);
      const patch = database.calls.updates[0].patch;
      expect(patch.status).to.equal('running');
      // attempts is incremented in SQL so concurrent claims cannot clobber it.
      expect(patch.attempts.raw).to.match(/attempts \+ 1/);
    });

    it('returns null and writes nothing when no job is due', async function () {
      const database = createFakeDatabase({ nextJob: null });

      const job = await claimNextJob({ database });

      expect(job).to.be.null;
      expect(database.calls.updates).to.have.lengthOf(0);
    });
  });

  describe('processJob', function () {
    it('marks the job done and hands the parsed payload to the handler', async function () {
      const database = createFakeDatabase();
      let received;

      registerHandler('note.enrich', async (payload) => {
        received = payload;
      });

      const result = await processJob(createJob(), { database });

      expect(result).to.deep.equal({ status: 'done' });
      expect(received).to.deep.equal({ noteId: 42 });
      expect(database.calls.updates[0].patch).to.include({ status: 'done' });
    });

    it('schedules a retry with exponential backoff on the first failure', async function () {
      const database = createFakeDatabase();
      registerHandler('note.enrich', async () => {
        throw new Error('provider timeout');
      });

      const result = await processJob(createJob({ attempts: 1 }), { database, baseDelayMs: 1_000 });

      expect(result.status).to.equal('queued');
      expect(result.retryInMs).to.equal(1_000);
      const { patch } = database.calls.updates[0];
      expect(patch.status).to.equal('queued');
      expect(patch.last_error).to.equal('provider timeout');
      expect(patch.run_after.getTime()).to.be.greaterThan(Date.now());
    });

    it('doubles the backoff on the second failure', async function () {
      const database = createFakeDatabase();
      registerHandler('note.enrich', async () => {
        throw new Error('still failing');
      });

      const result = await processJob(createJob({ attempts: 2 }), { database, baseDelayMs: 1_000 });

      expect(result.retryInMs).to.equal(2_000);
    });

    it('marks the job failed once attempts reach the cap', async function () {
      const database = createFakeDatabase();
      registerHandler('note.enrich', async () => {
        throw new Error('permanent');
      });

      const result = await processJob(createJob({ attempts: 3 }), { database, maxAttempts: 3 });

      expect(result).to.deep.equal({ status: 'failed', error: 'permanent' });
      expect(database.calls.updates[0].patch).to.include({
        status: 'failed',
        last_error: 'permanent',
      });
    });

    it('treats a missing handler as a retryable failure', async function () {
      const database = createFakeDatabase();

      const result = await processJob(createJob({ type: 'unregistered', attempts: 1 }), { database });

      expect(result.status).to.equal('queued');
      expect(result.error).to.contain('No handler registered');
    });
  });

  describe('runOnce', function () {
    it('returns null when nothing is due', async function () {
      const database = createFakeDatabase({ nextJob: null });
      expect(await runOnce({ database })).to.be.null;
    });

    it('claims and processes a due job', async function () {
      const database = createFakeDatabase({
        nextJob: { id: 3, type: 'note.enrich', payload: { noteId: 9 }, attempts: 0, status: 'queued' },
      });
      registerHandler('note.enrich', async () => {});

      const result = await runOnce({ database });

      expect(result).to.deep.equal({ status: 'done' });
    });
  });

  describe('registerHandler', function () {
    it('registers and unregisters a handler', function () {
      const off = registerHandler('note.enrich', async () => {});
      expect(registeredTypes()).to.include('note.enrich');
      off();
      expect(registeredTypes()).to.not.include('note.enrich');
    });

    it('rejects a non-function handler', function () {
      expect(() => registerHandler('note.enrich', 'nope')).to.throw();
    });
  });
});
