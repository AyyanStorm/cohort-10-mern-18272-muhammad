import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';

import { db } from '../config/db.js';
import { logger } from '../config/logger.js';
import tagRepository from '../repositories/tagRepository.js';
import workspaceRepository from '../repositories/workspaceRepository.js';
import { AppError } from '../utils/AppError.js';
import noteService from './noteService.js';
import taskService from './taskService.js';
import { runWithWorkspace } from '../utils/workspaceContext.js';

export const AUTOMATION_TRIGGERS = ['note.created', 'note.updated', 'task.created', 'task.updated', 'task.completed', 'schedule'];
export const AUTOMATION_ACTIONS = ['add_tag', 'move_to_folder', 'set_favorite', 'create_task', 'create_note'];
export const TASK_PRIORITIES = ['none', 'low', 'medium', 'high', 'urgent'];

const runningStorage = new AsyncLocalStorage();
let workerTimer = null;

function parseJson(value, fallback) {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function ruleDto(row) {
  return {
    id: row.id,
    name: row.name,
    triggerType: row.trigger_type,
    triggerConfig: parseJson(row.trigger_config, {}),
    conditions: parseJson(row.conditions, {}),
    actions: parseJson(row.actions, []),
    enabled: Boolean(row.enabled),
    nextRunAt: row.next_run_at,
    lastRunAt: row.last_run_at,
    runCount: row.run_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function runDto(row) {
  return {
    id: row.id,
    ruleId: row.rule_id,
    triggerType: row.trigger_type,
    status: row.status,
    detail: parseJson(row.detail, null),
    error: row.error || null,
    createdAt: row.created_at,
  };
}

function tokenDto(row) {
  return { id: row.id, label: row.label || '', lastUsedAt: row.last_used_at, createdAt: row.created_at, revokedAt: row.revoked_at };
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function escapeHtml(value) {
  return String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function asDateOnly(date) {
  return date.toISOString().slice(0, 10);
}

function interpolate(template, context) {
  return String(template || '').replace(/\{\{(note|task)\.(title|id)\}\}/g, (_, kind, field) => {
    const source = kind === 'note' ? context.note : context.task;
    return String(source?.[field] ?? '');
  });
}

function validateAction(action) {
  const type = action?.type;
  const params = action?.params || {};
  if (!AUTOMATION_ACTIONS.includes(type)) throw new AppError('Unsupported automation action', 400, 'AUTOMATION_ACTION_INVALID');
  if (type === 'add_tag') {
    if (!String(params.name || '').trim()) throw new AppError('add_tag requires a tag name', 400, 'AUTOMATION_ACTION_INVALID');
    return { type, params: { name: String(params.name).trim().slice(0, 50) } };
  }
  if (type === 'move_to_folder') {
    if (!String(params.folder || '').trim()) throw new AppError('move_to_folder requires a folder name', 400, 'AUTOMATION_ACTION_INVALID');
    return { type, params: { folder: String(params.folder).trim().slice(0, 100) } };
  }
  if (type === 'set_favorite') {
    return { type, params: { value: params.value !== false } };
  }
  if (type === 'create_task') {
    if (!String(params.title || '').trim()) throw new AppError('create_task requires a title', 400, 'AUTOMATION_ACTION_INVALID');
    const priority = TASK_PRIORITIES.includes(params.priority) ? params.priority : 'none';
    const dueInDays = params.dueInDays === undefined || params.dueInDays === null || params.dueInDays === '' ? null : Number(params.dueInDays);
    if (dueInDays !== null && (!Number.isInteger(dueInDays) || dueInDays < 0 || dueInDays > 365)) {
      throw new AppError('dueInDays must be between 0 and 365', 400, 'AUTOMATION_ACTION_INVALID');
    }
    return { type, params: { title: String(params.title).trim().slice(0, 255), description: String(params.description || '').slice(0, 5000), priority, dueInDays } };
  }
  if (!String(params.title || '').trim()) throw new AppError('create_note requires a title', 400, 'AUTOMATION_ACTION_INVALID');
  return { type, params: { title: String(params.title).trim().slice(0, 255), content: String(params.content || '').slice(0, 50000), folder: String(params.folder || '').trim().slice(0, 100) } };
}

function validateConditions(conditions = {}) {
  const clean = {};
  if (!conditions || typeof conditions !== 'object' || Array.isArray(conditions)) return clean;
  if (conditions.titleContains !== undefined && String(conditions.titleContains).trim()) clean.titleContains = String(conditions.titleContains).trim().slice(0, 200);
  if (conditions.contentContains !== undefined && String(conditions.contentContains).trim()) clean.contentContains = String(conditions.contentContains).trim().slice(0, 200);
  if (conditions.folder !== undefined && String(conditions.folder).trim()) clean.folder = String(conditions.folder).trim().slice(0, 100);
  if (conditions.priority !== undefined && String(conditions.priority).trim()) {
    if (!TASK_PRIORITIES.includes(conditions.priority)) throw new AppError('Invalid condition priority', 400, 'AUTOMATION_CONDITIONS_INVALID');
    clean.priority = conditions.priority;
  }
  if (conditions.status !== undefined && String(conditions.status).trim()) clean.status = String(conditions.status).trim().slice(0, 20);
  return clean;
}

function validateTriggerConfig(triggerType, config = {}) {
  if (triggerType !== 'schedule') return {};
  const interval = Number(config?.intervalMinutes ?? 60);
  if (!Number.isInteger(interval) || interval < 5 || interval > 43200) {
    throw new AppError('Schedule interval must be between 5 and 43200 minutes', 400, 'AUTOMATION_INTERVAL_INVALID');
  }
  return { intervalMinutes: interval };
}

function matchesConditions(conditions = {}, { note = null, task = null }) {
  if (conditions.titleContains) {
    const title = String(note?.title ?? task?.title ?? '').toLowerCase();
    if (!title.includes(String(conditions.titleContains).toLowerCase())) return false;
  }
  if (conditions.contentContains) {
    const content = String(note?.content ?? task?.description ?? '').toLowerCase();
    if (!content.includes(String(conditions.contentContains).toLowerCase())) return false;
  }
  if (conditions.folder) {
    const folder = String(note?.folder ?? task?.task_category ?? '').toLowerCase();
    if (!folder.includes(String(conditions.folder).toLowerCase())) return false;
  }
  if (conditions.priority) {
    if (!task || task.priority !== conditions.priority) return false;
  }
  if (conditions.status) {
    if (!task || task.status !== conditions.status) return false;
  }
  return true;
}

async function workspaceForRule(userId, payload) {
  const candidate = payload?.note?.workspace_id ?? payload?.task?.workspace_id ?? null;
  if (candidate) return Number(candidate);
  const fallback = await workspaceRepository.findDefaultForUser(userId);
  return fallback?.id ?? null;
}

async function executeActions(rule, context, userId) {
  const results = [];
  for (const rawAction of rule.actions) {
    const action = validateAction(rawAction);
    const { type, params } = action;
    if (type === 'add_tag') {
      if (!context.note?.id) throw new AppError('add_tag only applies to note triggers', 400, 'AUTOMATION_ACTION_UNSUPPORTED');
      let tag = await tagRepository.findByNameForUser(userId, params.name);
      if (!tag) tag = await tagRepository.create(userId, params.name);
      await tagRepository.attach(context.note.id, tag.id);
      results.push({ type, tagId: tag.id });
    } else if (type === 'move_to_folder') {
      if (!context.note?.id) throw new AppError('move_to_folder only applies to note triggers', 400, 'AUTOMATION_ACTION_UNSUPPORTED');
      await noteService.update(userId, context.note.id, { folder: params.folder });
      results.push({ type, folder: params.folder });
    } else if (type === 'set_favorite') {
      if (!context.note?.id) throw new AppError('set_favorite only applies to note triggers', 400, 'AUTOMATION_ACTION_UNSUPPORTED');
      await noteService.update(userId, context.note.id, { favorite: params.value });
      results.push({ type, value: params.value });
    } else if (type === 'create_task') {
      const body = {
        title: interpolate(params.title, context),
        description: interpolate(params.description, context),
        priority: params.priority,
      };
      if (params.dueInDays !== null) {
        const due = new Date();
        due.setDate(due.getDate() + params.dueInDays);
        body.due_date = asDateOnly(due);
      }
      if (context.note?.id) body.note_id = context.note.id;
      const task = await taskService.create(userId, body);
      results.push({ type, taskId: task.id });
    } else if (type === 'create_note') {
      const note = await noteService.create(userId, {
        title: interpolate(params.title, context),
        content: params.content,
        folder: params.folder,
      });
      results.push({ type, noteId: note.id });
    }
  }
  return results;
}

async function runRule(rule, userId, event, payload, workspaceId = null) {
  const conditions = parseJson(rule.conditions, {});
  const context = { note: payload?.note || null, task: payload?.task || null };
  if (event !== 'schedule' && !matchesConditions(conditions, context)) {
    await db('automation_runs').insert({
      rule_id: rule.id,
      user_id: userId,
      trigger_type: event,
      status: 'skipped',
      detail: JSON.stringify({ reason: 'conditions_not_met' }),
    });
    return { status: 'skipped' };
  }
  try {
    const wsId = workspaceId ?? (await workspaceForRule(userId, payload));
    const result = await runningStorage.run({ running: true }, () =>
      wsId ? runWithWorkspace(wsId, () => executeActions(rule, context, userId)) : executeActions(rule, context, userId),
    );
    await db('automation_runs').insert({
      rule_id: rule.id,
      user_id: userId,
      trigger_type: event,
      status: 'success',
      detail: JSON.stringify({ result }),
    });
    await db('automation_rules').where({ id: rule.id }).update({
      last_run_at: new Date(),
      run_count: Number(rule.run_count || 0) + 1,
      updated_at: new Date(),
    });
    return { status: 'success', result };
  } catch (error) {
    await db('automation_runs').insert({
      rule_id: rule.id,
      user_id: userId,
      trigger_type: event,
      status: 'failed',
      error: error.message,
    });
    await db('automation_rules').where({ id: rule.id }).update({ last_run_at: new Date(), updated_at: new Date() });
    logger.error({ event: 'automation.run_failed', ruleId: rule.id, userId, err: error }, 'automation rule failed');
    return { status: 'failed', error: error.message };
  }
}

export const automationService = {
  AUTOMATION_TRIGGERS,
  AUTOMATION_ACTIONS,
  TASK_PRIORITIES,

  async listRules(userId) {
    const rules = await db('automation_rules').where({ user_id: userId }).orderBy('created_at', 'desc');
    return { rules: rules.map(ruleDto), triggers: AUTOMATION_TRIGGERS, actions: AUTOMATION_ACTIONS };
  },

  async createRule(userId, payload) {
    const name = String(payload.name || '').trim().slice(0, 120);
    if (!name) throw new AppError('Rule name is required', 400, 'AUTOMATION_NAME_REQUIRED');
    if (!AUTOMATION_TRIGGERS.includes(payload.triggerType)) throw new AppError('Invalid automation trigger', 400, 'AUTOMATION_TRIGGER_INVALID');
    const actions = (Array.isArray(payload.actions) ? payload.actions : []).map(validateAction);
    if (actions.length === 0) throw new AppError('Add at least one action', 400, 'AUTOMATION_ACTIONS_REQUIRED');
    if (actions.length > 5) throw new AppError('A rule can have up to 5 actions', 400, 'AUTOMATION_ACTIONS_LIMIT');
    const triggerConfig = validateTriggerConfig(payload.triggerType, payload.triggerConfig || {});
    const conditions = validateConditions(payload.conditions || {});
    const nextRunAt = payload.triggerType === 'schedule' ? new Date(Date.now() + triggerConfig.intervalMinutes * 60_000) : null;
    const [id] = await db('automation_rules').insert({
      user_id: userId,
      name,
      trigger_type: payload.triggerType,
      trigger_config: JSON.stringify(triggerConfig),
      conditions: JSON.stringify(conditions),
      actions: JSON.stringify(actions),
      enabled: payload.enabled !== false,
      next_run_at: nextRunAt,
    });
    return { rule: ruleDto(await db('automation_rules').where({ id }).first()) };
  },

  async updateRule(userId, rawId, payload) {
    const id = Number(rawId);
    const existing = await db('automation_rules').where({ id, user_id: userId }).first();
    if (!existing) throw new AppError('Automation rule not found', 404, 'AUTOMATION_RULE_NOT_FOUND');
    const patch = { updated_at: new Date() };
    if (payload.name !== undefined) {
      const name = String(payload.name || '').trim().slice(0, 120);
      if (!name) throw new AppError('Rule name is required', 400, 'AUTOMATION_NAME_REQUIRED');
      patch.name = name;
    }
    if (payload.enabled !== undefined) patch.enabled = Boolean(payload.enabled);
    if (payload.actions !== undefined) {
      const actions = (Array.isArray(payload.actions) ? payload.actions : []).map(validateAction);
      if (actions.length === 0 || actions.length > 5) throw new AppError('Rules need 1 to 5 actions', 400, 'AUTOMATION_ACTIONS_INVALID');
      patch.actions = JSON.stringify(actions);
    }
    if (payload.conditions !== undefined) patch.conditions = JSON.stringify(validateConditions(payload.conditions || {}));
    if (payload.triggerType !== undefined) {
      if (!AUTOMATION_TRIGGERS.includes(payload.triggerType)) throw new AppError('Invalid automation trigger', 400, 'AUTOMATION_TRIGGER_INVALID');
      const config = validateTriggerConfig(payload.triggerType, payload.triggerConfig || parseJson(existing.trigger_config, {}));
      patch.trigger_type = payload.triggerType;
      patch.trigger_config = JSON.stringify(config);
      if (payload.triggerType === 'schedule') patch.next_run_at = new Date(Date.now() + config.intervalMinutes * 60_000);
    } else if (payload.triggerConfig !== undefined && existing.trigger_type === 'schedule') {
      const config = validateTriggerConfig('schedule', payload.triggerConfig || {});
      patch.trigger_config = JSON.stringify(config);
      patch.next_run_at = new Date(Date.now() + config.intervalMinutes * 60_000);
    }
    await db('automation_rules').where({ id }).update(patch);
    return { rule: ruleDto(await db('automation_rules').where({ id }).first()) };
  },

  async deleteRule(userId, rawId) {
    const id = Number(rawId);
    const existing = await db('automation_rules').where({ id, user_id: userId }).first();
    if (!existing) throw new AppError('Automation rule not found', 404, 'AUTOMATION_RULE_NOT_FOUND');
    await db('automation_rules').where({ id }).del();
    return { id, deleted: true };
  },

  async listRuns(userId, rawId = null, limit = 50) {
    const query = db('automation_runs').where({ user_id: userId }).orderBy('created_at', 'desc').limit(Math.min(Math.max(Number(limit) || 50, 1), 100));
    if (rawId) {
      const rule = await db('automation_rules').where({ id: Number(rawId), user_id: userId }).first();
      if (!rule) throw new AppError('Automation rule not found', 404, 'AUTOMATION_RULE_NOT_FOUND');
      query.andWhere({ rule_id: rule.id });
    }
    const rows = await query;
    return { runs: rows.map(runDto) };
  },

  async runRuleNow(userId, rawId) {
    const rule = await db('automation_rules').where({ id: Number(rawId), user_id: userId }).first();
    if (!rule) throw new AppError('Automation rule not found', 404, 'AUTOMATION_RULE_NOT_FOUND');
    if (rule.trigger_type === 'schedule') {
      const result = await runRule(rule, userId, 'schedule', {});
      const config = parseJson(rule.trigger_config, { intervalMinutes: 60 });
      await db('automation_rules').where({ id: rule.id }).update({ next_run_at: new Date(Date.now() + Number(config.intervalMinutes || 60) * 60_000) });
      return result;
    }
    return { status: 'skipped', reason: 'Event rules run when their trigger fires' };
  },

  async runForEvent(userId, event, payload = {}) {
    if (!userId || runningStorage.getStore()?.running) return { executed: 0 };
    const eventNames = [event];
    if (event === 'task.updated' && payload?.task?.status === 'completed') eventNames.push('task.completed');
    const rules = await db('automation_rules').where({ user_id: userId, enabled: true }).whereIn('trigger_type', eventNames);
    let executed = 0;
    for (const rule of rules) {
      await runRule(rule, userId, rule.trigger_type, payload);
      executed += 1;
    }
    return { executed };
  },

  async runDueScheduledRules() {
    const due = await db('automation_rules').where({ trigger_type: 'schedule', enabled: true }).where('next_run_at', '<=', new Date()).limit(50);
    for (const rule of due) {
      const config = parseJson(rule.trigger_config, { intervalMinutes: 60 });
      const interval = Number(config.intervalMinutes || 60);
      const result = await runRule(rule, rule.user_id, 'schedule', {});
      if (result.status === 'success') {
        await db('automation_rules').where({ id: rule.id }).update({ next_run_at: new Date(Date.now() + interval * 60_000) });
      }
    }
    return { processed: due.length };
  },

  startWorker() {
    if (workerTimer) return;
    workerTimer = setInterval(() => {
      this.runDueScheduledRules().catch((error) => logger.error({ event: 'automation.worker_failed', err: error }, 'automation worker failed'));
    }, 60_000);
    if (typeof workerTimer.unref === 'function') workerTimer.unref();
  },

  stopWorker() {
    if (workerTimer) clearInterval(workerTimer);
    workerTimer = null;
  },

  async listInboundTokens(userId) {
    const rows = await db('inbound_tokens').where({ user_id: userId }).orderBy('created_at', 'desc');
    return { tokens: rows.map(tokenDto) };
  },

  async createInboundToken(userId, { label = '' } = {}) {
    const raw = `inb_${crypto.randomBytes(24).toString('hex')}`;
    const [id] = await db('inbound_tokens').insert({
      user_id: userId,
      label: String(label || '').trim().slice(0, 100) || null,
      token_hash: sha256(raw),
    });
    const row = await db('inbound_tokens').where({ id }).first();
    return { token: raw, inboundToken: tokenDto(row) };
  },

  async revokeInboundToken(userId, rawId) {
    const id = Number(rawId);
    const row = await db('inbound_tokens').where({ id, user_id: userId }).first();
    if (!row) throw new AppError('Inbound token not found', 404, 'INBOUND_TOKEN_NOT_FOUND');
    if (!row.revoked_at) await db('inbound_tokens').where({ id }).update({ revoked_at: new Date() });
    return { id, revoked: true };
  },

  async authenticateInboundToken(rawToken) {
    const raw = String(rawToken || '').trim();
    const row = await db('inbound_tokens').where({ token_hash: sha256(raw) }).first();
    if (!row || row.revoked_at) throw new AppError('Inbound token is invalid', 404, 'INBOUND_TOKEN_INVALID');
    const user = await db('users').where({ id: row.user_id }).first();
    if (!user || (user.status && user.status !== 'active')) throw new AppError('Inbound token owner is not active', 403, 'INBOUND_TOKEN_INACTIVE');
    await db('inbound_tokens').where({ id: row.id }).update({ last_used_at: new Date() });
    return { userId: user.id, tokenId: row.id };
  },

  async ingestEmail(rawToken, payload) {
    const { userId } = await this.authenticateInboundToken(rawToken);
    const workspace = await workspaceRepository.findDefaultForUser(userId);
    const subject = String(payload?.subject || '').trim().slice(0, 250) || 'Email note';
    const html = payload?.html ? String(payload.html).slice(0, 100000) : `<p>${escapeHtml(payload?.text || '')}</p>`;
    const fromLine = payload?.from ? `<p><em>From: ${escapeHtml(String(payload.from).slice(0, 200))}</em></p>` : '';
    const note = await runWithWorkspace(workspace?.id ?? null, () =>
      noteService.create(userId, { title: subject, content: `${fromLine}${html}` }),
    );
    return { note };
  },

  async ingestShare(rawToken, payload) {
    const { userId } = await this.authenticateInboundToken(rawToken);
    let url;
    try {
      url = new URL(String(payload?.url || '').trim());
    } catch {
      throw new AppError('A valid URL is required', 400, 'INBOUND_URL_INVALID');
    }
    if (!['http:', 'https:'].includes(url.protocol)) throw new AppError('URL must use http or https', 400, 'INBOUND_URL_INVALID');
    const safeUrl = escapeHtml(url.toString());
    const safeTitle = escapeHtml(String(payload?.title || url.hostname).slice(0, 200));
    const safeText = escapeHtml(String(payload?.text || '').slice(0, 5000));
    const workspace = await workspaceRepository.findDefaultForUser(userId);
    const note = await runWithWorkspace(workspace?.id ?? null, () =>
      noteService.create(userId, {
        title: safeTitle,
        content: `<p><a href="${safeUrl}">${safeTitle}</a></p>${safeText ? `<p>${safeText}</p>` : ''}`,
      }),
    );
    return { note };
  },
};

export default automationService;
