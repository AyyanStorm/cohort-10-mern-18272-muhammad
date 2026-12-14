import { expect } from 'chai';
import knex from 'knex';

import env from '../../src/config/env.js';
import {
  claimNextJob,
  clearHandlers,
  enqueue,
  processJob,
  registerHandler,
} from '../../src/services/jobQueue.js';
import { migrateLatest, truncateAll } from '../helpers/db.js';

// Two independent pools stand in for two backend instances: separate
// connections, separate worker loops, one shared jobs table.
function newInstancePool() {
  return knex({
    client: 'mysql2',
    connection: {
      host: env.db.host,
      port: env.db.port,
      database: env.db.name,
      user: env.db.user,
      password: env.db.password,
      charset: 'utf8mb4',
      allowPublicKeyRetrieval: env.db.allowPublicKeyRetrieval,
    },
    pool: { min: 1, max: 2 },
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Mirrors startWorker's loop: claim one job, run it, repeat until the queue is
// empty. Slow handlers make the two workers overlap on purpose.
async function drain(pool, runs) {
  for (;;) {
    const job = await claimNextJob({ database: pool });
    if (!job) return;
    await processJob(job, { database: pool });
    runs.push(job.payload.n);
    await sleep(2);
  }
}

describe('job queue with multiple backend instances', function () {
  this.timeout(20000);

  let poolA;
  let poolB;

  before(async function () {
    await migrateLatest();
  });

  beforeEach(async function () {
    await truncateAll();
    poolA = newInstancePool();
    poolB = newInstancePool();
  });

  afterEach(async function () {
    clearHandlers();
    await poolA.destroy();
    await poolB.destroy();
  });

  it('hands a single queued job to exactly one of two pollers', async function () {
    await enqueue('demo.noop', { n: 1 });

    const [a, b] = await Promise.all([
      claimNextJob({ database: poolA }),
      claimNextJob({ database: poolB }),
    ]);

    const claimed = [a, b].filter(Boolean);
    expect(claimed).to.have.length(1);
    expect(claimed[0].payload.n).to.equal(1);
  });

  it('runs every job exactly once when two pollers drain the queue', async function () {
    const TOTAL = 20;
    const runs = [];

    registerHandler('demo.noop', async () => {
      await sleep(3);
    });

    for (let n = 1; n <= TOTAL; n += 1) {
      await enqueue('demo.noop', { n });
    }

    await Promise.all([drain(poolA, runs), drain(poolB, runs)]);

    const rows = await poolA('jobs').select('id', 'status', 'attempts');
    expect(runs).to.have.length(TOTAL);
    expect(new Set(runs).size).to.equal(TOTAL);
    expect(rows.every((row) => row.status === 'done')).to.equal(true);
    expect(rows.every((row) => Number(row.attempts) === 1)).to.equal(true);
  });

  it('commits the claim before the handler runs, releasing the row lock', async function () {
    let observed = null;

    registerHandler('demo.noop', async (payload, job) => {
      // Read through the *other* instance: the claim must be visible here,
      // which can only happen if claimNextJob's transaction already committed.
      const row = await poolB('jobs').where({ id: job.id }).first();
      observed = { status: row?.status, attempts: Number(row?.attempts) };
    });

    const jobId = await enqueue('demo.noop', { n: 1 });
    const job = await claimNextJob({ database: poolA });
    expect(job.id).to.equal(jobId);

    await processJob(job, { database: poolA });

    expect(observed).to.deep.equal({ status: 'running', attempts: 1 });

    // While the job is running the row is not locked: the other poller can
    // claim the next queued job normally.
    const second = await enqueue('demo.noop', { n: 2 });
    const other = await claimNextJob({ database: poolB });
    expect(other.id).to.equal(second);
  });
});
