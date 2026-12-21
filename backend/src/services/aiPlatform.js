// Central AI platform helpers: provider selection, opt-in/kill-switch/quota
// checks, caching, usage/cost ledger, JSON parsing and PII redaction for remote
// prompts. Every feature goes through runAi() so limits apply everywhere.

import crypto from 'node:crypto';

import { db } from '../config/db.js';
import env from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import localAi from './localAi.js';
import settingsService from './settingsService.js';

const DEFAULT_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
// Conservative default list prices per 1M tokens for the remote adapter. Local
// mode costs exactly zero; these only feed the usage ledger, never a bill.
const REMOTE_PRICE_PER_1M = { prompt: 0.15, completion: 0.6 };

export function getProviderInfo() {
  const hasRemote = Boolean(String(env.ai.providerApiKey || '').trim());
  return {
    hasRemote,
    provider: hasRemote ? 'openai-compatible' : 'local',
    model: hasRemote ? env.ai.model : 'memospace-local-v1',
  };
}

export function estimateTokens(text) {
  const value = String(text ?? '');
  if (!value) return 0;
  return Math.max(1, Math.ceil(value.length / 4));
}

export function redactInput(value) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return localAi.redactPII(value);
  if (Array.isArray(value)) return value.map((item) => redactInput(item));
  if (typeof value === 'object') {
    const output = {};
    for (const [key, item] of Object.entries(value)) {
      if (key === 'image_data' || key === 'base64') continue;
      output[key] = redactInput(item);
    }
    return output;
  }
  return value;
}

export function parseJsonLoose(raw) {
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}

function hashCacheKey(feature, input, providerInfo) {
  return crypto
    .createHash('sha256')
    .update(`${feature}:${providerInfo.provider}:${providerInfo.model}:${stableStringify(input)}`)
    .digest('hex');
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

async function loadAiUser(userId) {
  const user = await db('users')
    .where({ id: userId })
    .first('id', 'ai_suggestions_enabled', 'ai_daily_limit');
  if (!user) throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  return user;
}

export async function checkAvailability(userId, { settings = null, userRow = null } = {}) {
  if (!env.ai.enabled) {
    throw new AppError('AI features are disabled on this server.', 503, 'AI_DISABLED');
  }
  const resolvedSettings = settings ?? (await settingsService.getSettings());
  if (resolvedSettings.ai_global_enabled === false) {
    throw new AppError('AI features are currently disabled by an administrator.', 403, 'AI_DISABLED');
  }
  const user = userRow ?? (await loadAiUser(userId));
  if (user.ai_suggestions_enabled === false || Number(user.ai_suggestions_enabled) === 0) {
    throw new AppError('Turn on AI features in your profile to use them.', 403, 'AI_OPT_IN_REQUIRED');
  }
  const limit = Number(
    user.ai_daily_limit ??
      resolvedSettings.default_ai_daily_limit ??
      env.ai.dailyLimitPerUser ??
      50,
  );
  const [{ total }] = await db('ai_usage')
    .where({ user_id: userId, status: 'ok' })
    .where('cached', false)
    .andWhereRaw('DATE(created_at) = ?', [todayKey()])
    .count({ total: 'id' });
  const used = Number(total ?? 0);
  return {
    enabled: true,
    providerInfo: getProviderInfo(),
    limit,
    used,
    remaining: Math.max(0, limit - used),
    userEnabled: true,
    globalEnabled: true,
    serverEnabled: true,
  };
}

export async function getAiStatus(userId) {
  const settings = await settingsService.getSettings();
  const user = await loadAiUser(userId);
  const provider = getProviderInfo();
  const limit = Number(
    user.ai_daily_limit ?? settings.default_ai_daily_limit ?? env.ai.dailyLimitPerUser ?? 50,
  );
  const today = todayKey();
  const [[usedRow], [cachedRow], [monthRow]] = await Promise.all([
    db('ai_usage')
      .where({ user_id: userId, status: 'ok' })
      .where('cached', false)
      .andWhereRaw('DATE(created_at) = ?', [today])
      .count({ total: 'id' }),
    db('ai_usage')
      .where({ user_id: userId, status: 'ok', cached: true })
      .andWhereRaw('DATE(created_at) = ?', [today])
      .count({ total: 'id' }),
    db('ai_usage')
      .where({ user_id: userId, status: 'ok' })
      .andWhereRaw('DATE(created_at) >= ?', [`${today.slice(0, 7)}-01`])
      .sum({ cost: 'cost_usd' })
      .count({ total: 'id' }),
  ]);
  const used = Number(usedRow?.total ?? 0);
  const userEnabled = !(user.ai_suggestions_enabled === false || Number(user.ai_suggestions_enabled) === 0);
  const globalEnabled = settings.ai_global_enabled !== false;
  const serverEnabled = Boolean(env.ai.enabled);
  let reason = null;
  if (!serverEnabled) reason = 'AI_DISABLED';
  else if (!globalEnabled) reason = 'AI_DISABLED';
  else if (!userEnabled) reason = 'AI_OPT_IN_REQUIRED';
  else if (used >= limit) reason = 'AI_QUOTA_EXCEEDED';
  return {
    enabled: Boolean(serverEnabled && globalEnabled && userEnabled && used < limit),
    serverEnabled,
    globalEnabled,
    userEnabled,
    reason,
    provider: provider.provider,
    model: provider.model,
    localFallback: !provider.hasRemote,
    remoteConfigured: provider.hasRemote,
    dailyLimit: limit,
    usedToday: used,
    remaining: Math.max(0, limit - used),
    cachedToday: Number(cachedRow?.total ?? 0),
    callsThisMonth: Number(monthRow?.total ?? 0),
    costThisMonthUsd: Number(Number(monthRow?.cost ?? 0).toFixed(6)),
    cacheTtlHours: 24,
  };
}

export async function recordUsage({
  userId,
  workspaceId = null,
  feature,
  provider,
  model,
  promptTokens = 0,
  completionTokens = 0,
  costUsd = 0,
  cached = false,
  status = 'ok',
  latencyMs = 0,
}) {
  const totalTokens = promptTokens + completionTokens;
  const [id] = await db('ai_usage').insert({
    user_id: userId,
    workspace_id: workspaceId ?? currentWorkspaceId() ?? null,
    feature,
    provider,
    model,
    prompt_tokens: promptTokens,
    completion_tokens: completionTokens,
    total_tokens: totalTokens,
    cost_usd: costUsd,
    cached,
    status,
    latency_ms: latencyMs,
  });
  return id;
}

function computeCost(providerInfo, promptTokens, completionTokens) {
  if (!providerInfo.hasRemote) return 0;
  const cost =
    (promptTokens / 1_000_000) * REMOTE_PRICE_PER_1M.prompt +
    (completionTokens / 1_000_000) * REMOTE_PRICE_PER_1M.completion;
  return Number(cost.toFixed(6));
}

/**
 * Run one AI feature. The callback split lets each feature keep its own local
 * algorithm and remote prompt/parser while sharing every policy check.
 *
 * @param {object} options
 * @param {number} options.userId
 * @param {string} options.feature
 * @param {any} options.input
 * @param {(input: any) => Promise<any>|any} options.local
 * @param {(redactedInput: any, context: object) => Promise<any>} [options.remote]
 * @param {boolean} [options.cache]
 * @param {number} [options.cacheTtlMs]
 */
export async function runAi({
  userId,
  feature,
  input,
  local,
  remote = null,
  cache = true,
  cacheTtlMs = DEFAULT_CACHE_TTL_MS,
}) {
  const availability = await checkAvailability(userId);
  if (availability.remaining <= 0) {
    throw new AppError(
      'Daily AI limit reached. Try again tomorrow or ask an administrator for a higher limit.',
      429,
      'AI_QUOTA_EXCEEDED',
    );
  }
  const providerInfo = availability.providerInfo;
  const startedAt = Date.now();
  const key = cache ? hashCacheKey(feature, input, providerInfo) : null;

  if (key) {
    const cached = await db('ai_cache')
      .where({ user_id: userId, feature, cache_key: key })
      .andWhere('expires_at', '>', db.fn.now())
      .first();
    if (cached) {
      let result = null;
      try {
        result = JSON.parse(cached.response);
      } catch {
        result = null;
      }
      if (result !== null) {
        await recordUsage({
          userId,
          feature,
          provider: providerInfo.provider,
          model: providerInfo.model,
          cached: true,
          status: 'ok',
          latencyMs: Date.now() - startedAt,
        });
        return {
          result,
          meta: {
            feature,
            provider: providerInfo.provider,
            model: providerInfo.model,
            local: !providerInfo.hasRemote,
            cached: true,
            usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, costUsd: 0 },
            latencyMs: Date.now() - startedAt,
          },
        };
      }
    }
  }

  let result;
  try {
    if (providerInfo.hasRemote && typeof remote === 'function') {
      const redacted = redactInput(input);
      result = await remote(redacted, { provider: providerInfo.provider, model: providerInfo.model });
    } else {
      result = await local(input);
    }
  } catch (error) {
    await recordUsage({
      userId,
      feature,
      provider: providerInfo.provider,
      model: providerInfo.model,
      status: 'error',
      latencyMs: Date.now() - startedAt,
    }).catch(() => {});
    logger.warn({ event: 'ai.provider_error', feature, userId, err: error }, 'ai request failed');
    if (error instanceof AppError) throw error;
    throw new AppError(
      'The AI provider is unavailable right now. Check the provider configuration or try again.',
      502,
      'AI_PROVIDER_ERROR',
    );
  }

  const promptText = typeof input === 'string' ? input : JSON.stringify(input);
  const outputText = typeof result === 'string' ? result : JSON.stringify(result);
  const promptTokens = estimateTokens(promptText);
  const completionTokens = estimateTokens(outputText);
  const costUsd = computeCost(providerInfo, promptTokens, completionTokens);
  const latencyMs = Date.now() - startedAt;

  await recordUsage({
    userId,
    feature,
    provider: providerInfo.provider,
    model: providerInfo.model,
    promptTokens,
    completionTokens,
    costUsd,
    cached: false,
    status: 'ok',
    latencyMs,
  });

  if (key) {
    const expiresAt = new Date(Date.now() + cacheTtlMs);
    await db('ai_cache')
      .insert({
        user_id: userId,
        feature,
        cache_key: key,
        response: JSON.stringify(result),
        expires_at: expiresAt,
      })
      .onConflict(['user_id', 'feature', 'cache_key'])
      .merge({ response: JSON.stringify(result), expires_at: expiresAt, created_at: db.fn.now() })
      .catch(() => {});
  }

  return {
    result,
    meta: {
      feature,
      provider: providerInfo.provider,
      model: providerInfo.model,
      local: !providerInfo.hasRemote,
      cached: false,
      usage: { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens, costUsd },
      latencyMs,
    },
  };
}

export async function listAiUsage(userId, { limit = 20 } = {}) {
  const bounded = Math.min(100, Math.max(1, Number(limit) || 20));
  const rows = await db('ai_usage')
    .where({ user_id: userId })
    .orderBy('id', 'desc')
    .limit(bounded);
  const summary = await getAiStatus(userId);
  return {
    usage: rows.map((row) => ({
      id: row.id,
      feature: row.feature,
      provider: row.provider,
      model: row.model,
      promptTokens: row.prompt_tokens,
      completionTokens: row.completion_tokens,
      totalTokens: row.total_tokens,
      costUsd: Number(row.cost_usd),
      cached: Boolean(row.cached),
      status: row.status,
      latencyMs: row.latency_ms,
      createdAt: row.created_at,
    })),
    summary: {
      usedToday: summary.usedToday,
      dailyLimit: summary.dailyLimit,
      remaining: summary.remaining,
      cachedToday: summary.cachedToday,
      callsThisMonth: summary.callsThisMonth,
      costThisMonthUsd: summary.costThisMonthUsd,
    },
  };
}

export default {
  getProviderInfo,
  estimateTokens,
  redactInput,
  parseJsonLoose,
  checkAvailability,
  getAiStatus,
  recordUsage,
  runAi,
  listAiUsage,
};
