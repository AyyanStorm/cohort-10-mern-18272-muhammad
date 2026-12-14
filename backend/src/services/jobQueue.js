import { db } from '../config/db.js';
import { logger } from '../config/logger.js';

// Durable, database-backed job queue. Deliberately small: one table, one poller,
// at-most-once delivery per attempt guarded by a row lock. No model calls live
// here — handlers are registered by feature modules and do the actual work.

const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_BASE_DELAY_MS = 1_000;
const DEFAULT_POLL_INTERVAL_MS = 5_000;

const handlers = new Map();

/**
 * Register the function that processes a job type.
 * @returns {() => void} unregister
 */
export function registerHandler(type, handler) {
  if (typeof type !== 'string' || type.trim() === '') {
    throw new Error('job type must be a non-empty string');
  }
  if (typeof handler !== 'function') {
    throw new Error('job handler must be a function');
  }
  handlers.set(type, handler);
  return () => handlers.delete(type);
}

export function registeredTypes() {
  return [...handlers.keys()];
}

export function clearHandlers() {
  handlers.clear();
}

function normalizePayload(payload) {
  if (payload === null || payload === undefined) return null;
  if (typeof payload !== 'string') return payload;
  try {
    return JSON.parse(payload);
  } catch {
    return payload;
  }
}

/**
 * Persist a job for the worker to pick up later.
 * @param {string} type
 * @param {object} payload
 * @param {{runAfter?: Date, database?: import('knex').Knex}} options
 * @returns {Promise<number>} job id
 */
export async function enqueue(type, payload = {}, { runAfter = null, database = db, userId = null } = {}) {
  if (typeof type !== 'string' || type.trim() === '') {
    throw new Error('job type must be a non-empty string');
  }

  const record = {
    type,
    payload: JSON.stringify(payload ?? {}),
    status: 'queued',
    attempts: 0,
  };
  if (runAfter) record.run_after = runAfter;
  // Who the work is billed to; the daily AI cap counts rows by this column.
  if (userId !== null && userId !== undefined) record.user_id = userId;

  const [id] = await database('jobs').insert(record);
  logger.info({ jobId: id, type }, 'job enqueued');
  return id;
}

/**
 * Atomically take the next due job. The row lock plus SKIP LOCKED means two
 * workers can poll at once without either one handing out the same job.
 *
 * The SELECT ... FOR UPDATE, the `status = running` flip and the attempt
 * increment all happen in one short transaction. The handler runs only after
 * this function returns — i.e. after COMMIT — so the row lock is released while
 * the job does its work instead of being held for the whole LLM call.
 *
 * @returns {Promise<object|null>} claimed job (attempts already incremented)
 */
export async function claimNextJob({ now = null, database = db } = {}) {
  return database.transaction(async (trx) => {
    const row = await trx('jobs')
      .where('status', 'queued')
      .andWhere('run_after', '<=', now ?? trx.fn.now())
      .orderBy('id', 'asc')
      .limit(1)
      .forUpdate()
      .skipLocked()
      .first();

    if (!row) return null;

    const attempts = Number(row.attempts) + 1;
    const updated = await trx('jobs')
      .where({ id: row.id, status: 'queued' })
      .update({ status: 'running', attempts: trx.raw('attempts + 1'), updated_at: trx.fn.now() });

    // Another worker won the row between the select and the update.
    if (!updated) return null;

    return {
      ...row,
      payload: normalizePayload(row.payload),
      status: 'running',
      attempts,
    };
  });
}

/**
 * Run a claimed job through its handler, recording the outcome.
 * Failure under the attempt cap schedules an exponential-backoff retry;
 * exhausting the cap marks the job failed for a human to inspect.
 */
export async function processJob(
  job,
  { database = db, maxAttempts = DEFAULT_MAX_ATTEMPTS, baseDelayMs = DEFAULT_BASE_DELAY_MS } = {},
) {
  const handler = handlers.get(job.type);

  try {
    if (!handler) {
      const error = new Error(`No handler registered for job type "${job.type}"`);
      error.code = 'JOB_HANDLER_MISSING';
      throw error;
    }

    await handler(job.payload, job);
    await database('jobs')
      .where({ id: job.id })
      .update({ status: 'done', last_error: null, updated_at: database.fn.now() });

    logger.info({ jobId: job.id, type: job.type, attempts: job.attempts }, 'job completed');
    return { status: 'done' };
  } catch (error) {
    const message = error?.message ?? String(error);

    if (job.attempts >= maxAttempts) {
      await database('jobs')
        .where({ id: job.id })
        .update({ status: 'failed', last_error: message, updated_at: database.fn.now() });

      logger.error(
        { jobId: job.id, type: job.type, attempts: job.attempts, err: error },
        'job failed permanently',
      );
      return { status: 'failed', error: message };
    }

    const delayMs = baseDelayMs * 2 ** (job.attempts - 1);
    const runAfter = new Date(Date.now() + delayMs);
    await database('jobs')
      .where({ id: job.id })
      .update({
        status: 'queued',
        run_after: runAfter,
        last_error: message,
        updated_at: database.fn.now(),
      });

    logger.warn(
      { jobId: job.id, type: job.type, attempts: job.attempts, delayMs, err: error },
      'job failed, retry scheduled',
    );
    return { status: 'queued', retryInMs: delayMs, error: message };
  }
}

export async function runOnce(options = {}) {
  const { database = db, ...processOptions } = options;
  const job = await claimNextJob({ database });
  if (!job) return null;
  return processJob(job, { database, ...processOptions });
}

let pollTimer = null;
let inFlight = null;
let stopped = true;

/**
 * Start the polling worker. Returns a stop function; the timer is unref'd so it
 * never keeps the process alive on its own.
 */
export function startWorker({ intervalMs = DEFAULT_POLL_INTERVAL_MS, database = db, ...processOptions } = {}) {
  if (pollTimer) return stopWorker;

  stopped = false;
  logger.info({ intervalMs, handlers: registeredTypes() }, 'job worker started');

  const tick = async () => {
    if (stopped) return;
    try {
      inFlight = runOnce({ database, ...processOptions });
      await inFlight;
    } catch (error) {
      logger.error({ err: error }, 'job worker tick failed');
    } finally {
      inFlight = null;
      if (!stopped) {
        pollTimer = setTimeout(tick, intervalMs);
        pollTimer.unref?.();
      }
    }
  };

  pollTimer = setTimeout(tick, 0);
  pollTimer.unref?.();

  return stopWorker;
}

/**
 * Stop polling and wait for the job currently in flight, if any.
 */
export async function stopWorker() {
  stopped = true;
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
  if (inFlight) {
    await inFlight.catch(() => {});
    inFlight = null;
  }
}

export default {
  enqueue,
  claimNextJob,
  processJob,
  registerHandler,
  registeredTypes,
  runOnce,
  startWorker,
  stopWorker,
};
