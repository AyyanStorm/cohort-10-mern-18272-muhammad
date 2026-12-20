import { db } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import auditService from './auditService.js';

function dayKey(date) {
  return new Date(date).toISOString().slice(0, 10);
}

function lastNDays(n) {
  const days = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i -= 1) days.push(dayKey(new Date(now.getTime() - i * 86400000)));
  return days;
}

function fillSeries(rows, days, valueKey = 'count') {
  const map = new Map(rows.map((row) => [dayKey(row.day), Number(row[valueKey] ?? 0)]));
  return days.map((day) => ({ day, count: map.get(day) ?? 0 }));
}

async function distinctActiveUserIds(since) {
  const sessionUsers = await db('user_sessions').where('created_at', '>=', since).pluck('user_id');
  const auditUsers = await db('audit_logs').where('created_at', '>=', since).whereNotNull('actor_id').pluck('actor_id');
  return new Set([...sessionUsers, ...auditUsers].map(Number));
}

export const adminStatsService = {
  async stats() {
    const days = lastNDays(30);
    const since30 = new Date(Date.now() - 30 * 86400000);
    const since1 = new Date(Date.now() - 86400000);
    const since7 = new Date(Date.now() - 7 * 86400000);
    const [signupRows, noteCount, storageA, storageV, aiRows, aiFailRows, jobRows, dauIds, wauIds] = await Promise.all([
      db('users').where('created_at', '>=', since30).select(db.raw('DATE(created_at) as day'), db.raw('COUNT(*) as count')).groupByRaw('DATE(created_at)'),
      db('notes').whereNull('deleted_at').count({ total: '*' }).first(),
      db('note_attachments').sum({ total: 'size_bytes' }).first(),
      db('file_versions').sum({ total: 'size_bytes' }).first(),
      db('jobs').where('type', 'like', 'ai.%').andWhere('created_at', '>=', since30).select(db.raw('DATE(created_at) as day'), db.raw('COUNT(*) as count')).groupByRaw('DATE(created_at)'),
      db('jobs').where('type', 'like', 'ai.%').andWhere('status', 'failed').andWhere('created_at', '>=', since30).select(db.raw('DATE(created_at) as day'), db.raw('COUNT(*) as count')).groupByRaw('DATE(created_at)'),
      db('jobs').select('status', db.raw('COUNT(*) as count')).groupBy('status'),
      distinctActiveUserIds(since1),
      distinctActiveUserIds(since7),
    ]);
    const jobHealth = { queued: 0, running: 0, done: 0, failed: 0 };
    for (const row of jobRows) { if (row.status in jobHealth) jobHealth[row.status] = Number(row.count); }
    const totalJobs = Object.values(jobHealth).reduce((a, b) => a + b, 0);
    return {
      signupsPerDay: fillSeries(signupRows, days),
      dau: dauIds.size,
      wau: wauIds.size,
      totalNotes: Number(noteCount?.total ?? 0),
      storageBytes: Number(storageA?.total ?? 0) + Number(storageV?.total ?? 0),
      aiCallsPerDay: fillSeries(aiRows, days),
      aiFailuresPerDay: fillSeries(aiFailRows, days),
      jobs: jobHealth,
      errorRate: totalJobs > 0 ? Number(((jobHealth.failed / totalJobs) * 100).toFixed(2)) : 0,
    };
  },

  async listJobs(query = {}) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 25));
    const status = query.status || 'failed';
    const base = db('jobs').where({ status });
    const [{ total }] = await base.clone().count({ total: '*' });
    const rows = await base.clone().select('id', 'type', 'status', 'attempts', 'run_after', 'last_error', 'user_id', 'created_at', 'updated_at').orderBy('updated_at', 'desc').orderBy('id', 'desc').limit(limit).offset((page - 1) * limit);
    const healthRows = await db('jobs').select('status', db.raw('COUNT(*) as count')).groupBy('status');
    const queue = { queued: 0, running: 0, done: 0, failed: 0 };
    for (const row of healthRows) { if (row.status in queue) queue[row.status] = Number(row.count); }
    const totalNum = Number(total);
    return {
      queue,
      jobs: rows.map((row) => ({ id: row.id, type: row.type, status: row.status, attempts: row.attempts, runAfter: row.run_after, lastError: row.last_error, userId: row.user_id, createdAt: row.created_at, updatedAt: row.updated_at })),
      pagination: { page, limit, total: totalNum, hasMore: page * limit < totalNum, totalPages: Math.max(1, Math.ceil(totalNum / limit)) },
    };
  },

  async retryJob(actor, id, req = null) {
    const job = await db('jobs').where({ id }).first();
    if (!job) throw new AppError('Job not found', 404, 'JOB_NOT_FOUND');
    if (!['failed', 'queued'].includes(job.status)) throw new AppError('Only failed or queued jobs can be retried', 400, 'JOB_NOT_RETRYABLE');
    await db.transaction(async (trx) => {
      await trx('jobs').where({ id }).update({ status: 'queued', attempts: 0, run_after: trx.fn.now(), last_error: null, updated_at: trx.fn.now() });
      await auditService.log({ actorId: actor.id, actorRole: actor.role, action: 'job.retried', targetType: 'job', targetId: id, metadata: { type: job.type } }, { trx, req });
    });
    return { job: { id, status: 'queued' } };
  },

  async discardJob(actor, id, req = null) {
    const job = await db('jobs').where({ id }).first();
    if (!job) throw new AppError('Job not found', 404, 'JOB_NOT_FOUND');
    await db.transaction(async (trx) => {
      await trx('jobs').where({ id }).del();
      await auditService.log({ actorId: actor.id, actorRole: actor.role, action: 'job.discarded', targetType: 'job', targetId: id, metadata: { type: job.type, status: job.status } }, { trx, req });
    });
    return { id };
  },
};

export default adminStatsService;
