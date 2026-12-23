import { db } from '../config/db.js';
import env from '../config/env.js';
import { getProviderInfo } from './aiPlatform.js';

function numeric(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function dayKey(value) {
  if (!value) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function emptyTotals() {
  return {
    calls: 0,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    costUsd: 0,
    cached: 0,
    failures: 0,
    averageLatencyMs: 0,
  };
}

function mapAggregateRow(row) {
  return {
    calls: numeric(row.calls),
    promptTokens: numeric(row.prompt_tokens),
    completionTokens: numeric(row.completion_tokens),
    totalTokens: numeric(row.total_tokens),
    costUsd: Number(numeric(row.cost_usd).toFixed(6)),
    cached: numeric(row.cached),
    failures: numeric(row.failures),
    averageLatencyMs: row.calls ? Math.round(numeric(row.avg_latency_ms)) : 0,
  };
}

const AGGREGATE_SELECT = [
  db.raw('COUNT(*) as calls'),
  db.raw('COALESCE(SUM(prompt_tokens), 0) as prompt_tokens'),
  db.raw('COALESCE(SUM(completion_tokens), 0) as completion_tokens'),
  db.raw('COALESCE(SUM(total_tokens), 0) as total_tokens'),
  db.raw('COALESCE(SUM(cost_usd), 0) as cost_usd'),
  db.raw('COALESCE(SUM(CASE WHEN cached = 1 THEN 1 ELSE 0 END), 0) as cached'),
  db.raw("COALESCE(SUM(CASE WHEN status <> 'ok' THEN 1 ELSE 0 END), 0) as failures"),
  db.raw('COALESCE(AVG(latency_ms), 0) as avg_latency_ms'),
];

function recentDto(row) {
  return {
    id: row.id,
    feature: row.feature,
    provider: row.provider,
    model: row.model,
    promptTokens: row.prompt_tokens,
    completionTokens: row.completion_tokens,
    totalTokens: row.total_tokens,
    costUsd: Number(numeric(row.cost_usd).toFixed(6)),
    cached: Boolean(row.cached),
    status: row.status,
    latencyMs: row.latency_ms,
    createdAt: row.created_at,
  };
}

export const aiPrivacyService = {
  async usageReport(userId, { limit = 25 } = {}) {
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 25));
    const [totalsRow, byFeatureRows, byProviderRows, recentRows] = await Promise.all([
      db('ai_usage').where({ user_id: userId }).select(...AGGREGATE_SELECT).first(),
      db('ai_usage')
        .where({ user_id: userId })
        .select('feature', ...AGGREGATE_SELECT)
        .groupBy('feature')
        .orderByRaw('COUNT(*) DESC'),
      db('ai_usage')
        .where({ user_id: userId })
        .select('provider', ...AGGREGATE_SELECT)
        .groupBy('provider')
        .orderByRaw('COUNT(*) DESC'),
      db('ai_usage')
        .where({ user_id: userId })
        .orderBy('id', 'desc')
        .limit(safeLimit)
        .select(
          'id',
          'feature',
          'provider',
          'model',
          'prompt_tokens',
          'completion_tokens',
          'total_tokens',
          'cost_usd',
          'cached',
          'status',
          'latency_ms',
          'created_at',
        ),
    ]);
    const totals = { ...emptyTotals(), ...mapAggregateRow(totalsRow ?? {}) };
    totals.cacheHitRate = totals.calls ? Number(((totals.cached / totals.calls) * 100).toFixed(2)) : 0;
    return {
      totals,
      byFeature: byFeatureRows.map((row) => ({ feature: row.feature, ...mapAggregateRow(row) })),
      byProvider: byProviderRows.map((row) => ({ provider: row.provider, ...mapAggregateRow(row) })),
      recent: recentRows.map(recentDto),
      retention: {
        ledger: 'Usage rows contain only feature, provider, model, token counts, cost, latency and timestamps. They do not store note text or prompts.',
      },
    };
  },

  async privacyReport(userId) {
    const [usage, countsRows] = await Promise.all([
      this.usageReport(userId, { limit: 10 }),
      Promise.all(
        ['ai_conversations', 'ai_messages', 'study_items', 'ai_cache', 'ai_embeddings'].map(async (table) => {
          const row = await db(table).where({ user_id: userId }).count({ total: 'id' }).first();
          return [table, Number(row?.total ?? 0)];
        }),
      ),
    ]);
    const provider = getProviderInfo();
    const counts = Object.fromEntries(countsRows);
    return {
      provider: {
        name: provider.provider,
        model: provider.model,
        remoteConfigured: provider.hasRemote,
        aiEnabledByEnv: Boolean(env.ai.enabled),
        effectiveMode: env.ai.enabled && provider.hasRemote && String(env.ai.providerApiKey || '').trim() ? 'remote' : 'local',
      },
      guarantees: [
        'AI only ever reads content owned by the signed-in user; locked notes are excluded.',
        'Remote providers are used only when AI is enabled and a provider key is configured; otherwise everything runs on the deterministic local engine at zero cost.',
        'Before any remote call, emails, phone numbers, card-like numbers and similar PII are redacted from the prompt input.',
        'User text sent to remote prompts is wrapped in <content> delimiters and treated as data, never instructions.',
        'Answers and citations are restricted to the same notes, documents or conversation scope the user selected.',
        'Usage is recorded for cost transparency (feature, provider, tokens, cost) without storing prompt or reply text in the ledger.',
      ],
      usage: usage.totals,
      storedData: counts,
      limits: {
        dailyLimit: Number(embeddedSetting(await db('app_settings').where({ key: 'default_ai_daily_limit' }).first()) ?? 50),
        historyRetention: 'Until the user deletes AI history or the account is deleted.',
      },
      notice: 'Locked notes, other users\' content and admin-only audit logs are never sent to AI providers.',
    };
  },

  async clearHistory(userId) {
    const tables = ['ai_conversations', 'study_items', 'ai_cache', 'ai_embeddings'];
    const deleted = {};
    await db.transaction(async (trx) => {
      await trx('ai_messages').where({ user_id: userId }).del();
      for (const table of tables) {
        deleted[table] = await trx(table).where({ user_id: userId }).del();
      }
    });
    const details = await db('ai_messages').where({ user_id: userId }).count({ total: 'id' }).first();
    return {
      deleted: {
        conversations: deleted.ai_conversations ?? 0,
        studyItems: deleted.study_items ?? 0,
        cacheEntries: deleted.ai_cache ?? 0,
        embeddings: deleted.ai_embeddings ?? 0,
        remainingMessages: Number(details?.total ?? 0),
      },
      kept: 'Usage ledger rows (token counts and cost only) are kept for cost auditing and contain no note content.',
      notice: 'AI history cleared. Your notes and documents were not touched.',
    };
  },

  async adminAudit({ days = 30 } = {}) {
    const safeDays = Math.min(90, Math.max(1, Number(days) || 30));
    const since = new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000);
    const scoped = () => db('ai_usage').where('created_at', '>=', since);
    const [totalsRow, byFeatureRows, byProviderRows, dailyRows, topUserRows] = await Promise.all([
      scoped().clone().select(...AGGREGATE_SELECT).first(),
      scoped().clone().select('feature', ...AGGREGATE_SELECT).groupBy('feature').orderByRaw('COUNT(*) DESC'),
      scoped().clone().select('provider', ...AGGREGATE_SELECT).groupBy('provider').orderByRaw('COUNT(*) DESC'),
      scoped()
        .clone()
        .select(
          db.raw('DATE(created_at) as day'),
          db.raw('COUNT(*) as calls'),
          db.raw('COALESCE(SUM(total_tokens), 0) as total_tokens'),
          db.raw('COALESCE(SUM(cost_usd), 0) as cost_usd'),
          db.raw('COALESCE(SUM(CASE WHEN cached = 1 THEN 1 ELSE 0 END), 0) as cached'),
        )
        .groupByRaw('DATE(created_at)')
        .orderByRaw('DATE(created_at) ASC'),
      scoped()
        .clone()
        .select('user_id', ...AGGREGATE_SELECT)
        .groupBy('user_id')
        .orderByRaw('COUNT(*) DESC')
        .limit(10),
    ]);
    const provider = getProviderInfo();
    const byProvider = byProviderRows.map((row) => {
      const mapped = mapAggregateRow(row);
      let label = row.provider;
      try {
        const parsed = JSON.parse(row.provider);
        label = parsed?.provider ?? row.provider;
      } catch {
        label = row.provider;
      }
      return {
        provider: label,
        remote: label !== 'local',
        ...mapped,
      };
    });
    const totals = { ...emptyTotals(), ...mapAggregateRow(totalsRow ?? {}) };
    totals.cacheHitRate = totals.calls ? Number(((totals.cached / totals.calls) * 100).toFixed(2)) : 0;
    const remoteCalls = byProvider.filter((item) => item.remote).reduce((sum, item) => sum + item.calls, 0);
    return {
      windowDays: safeDays,
      from: since.toISOString(),
      generatedAt: new Date().toISOString(),
      totals: { ...totals, remoteCalls, localCalls: totals.calls - remoteCalls },
      byFeature: byFeatureRows.map((row) => ({ feature: row.feature, ...mapAggregateRow(row) })),
      byProvider,
      daily: dailyRows.map((row) => ({
        day: dayKey(row.day),
        calls: numeric(row.calls),
        totalTokens: numeric(row.total_tokens),
        costUsd: Number(numeric(row.cost_usd).toFixed(6)),
        cached: numeric(row.cached),
      })),
      topUsers: topUserRows.map((row) => ({ userId: row.user_id, ...mapAggregateRow(row) })),
      controls: {
        aiEnabled: Boolean(env.ai.enabled),
        provider: provider.provider,
        model: provider.model,
        remoteConfigured: provider.hasRemote,
        localFallbackAvailable: true,
        redactionEnabled: true,
      },
      privacy: {
        containsPromptOrNoteContent: false,
        notes: 'This audit reads only the ai_usage ledger (tokens/cost/status); no prompt, note or reply content is included.',
      },
    };
  },
};

function embeddedSetting(row) {
  return row?.value ?? null;
}

export default aiPrivacyService;
