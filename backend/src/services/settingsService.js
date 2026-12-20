import { db } from '../config/db.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';
import adminUserService from './adminUserService.js';
import auditService from './auditService.js';

export const DEFAULT_SETTINGS = Object.freeze({
  registration_open: true,
  ai_global_enabled: true,
  default_ai_daily_limit: 50,
  maintenance_mode: false,
  support_access_disabled: false,
});

const SETTING_TYPES = {
  registration_open: 'boolean',
  ai_global_enabled: 'boolean',
  default_ai_daily_limit: 'integer',
  maintenance_mode: 'boolean',
  support_access_disabled: 'boolean',
};

function parseValue(raw) {
  if (raw && typeof raw === 'object' && 'value' in raw && Object.keys(raw).length === 1) return raw.value;
  return raw;
}

function coerce(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    if (value === 'true') return true;
    if (value === 'false') return false;
    if (/^-?\d+$/.test(value)) return Number(value);
    try { return JSON.parse(value); } catch { return value; }
  }
  return value;
}

async function readSettings() {
  const rows = await db('app_settings').select('key', 'value');
  const settings = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    const value = coerce(parseValue(row.value));
    if (value !== undefined) settings[row.key] = value;
  }
  return settings;
}

export const settingsService = {
  async getSettings() {
    return readSettings();
  },

  async get(key) {
    const settings = await readSettings();
    return settings[key];
  },

  async updateSettings(actor, payload, req = null) {
    if (!payload || !payload.password) throw new AppError('Re-enter your password to change settings', 401, 'STEP_UP_REQUIRED');
    await adminUserService.verifyStepUp(actor.id, payload.password);
    const changes = {};
    for (const [key, value] of Object.entries(payload)) {
      if (key === 'password') continue;
      if (!(key in SETTING_TYPES)) throw new AppError(`Unknown setting: ${key}`, 400, 'INVALID_SETTING');
      const type = SETTING_TYPES[key];
      if (type === 'boolean' && typeof value !== 'boolean') throw new AppError(`${key} must be a boolean`, 400, 'INVALID_SETTING_VALUE');
      if (type === 'integer' && (!Number.isInteger(value) || value < 0 || value > 100000)) throw new AppError(`${key} must be a non-negative integer`, 400, 'INVALID_SETTING_VALUE');
      changes[key] = value;
    }
    if (Object.keys(changes).length === 0) throw new AppError('No settings to update', 400, 'NO_FIELDS');
    const result = await db.transaction(async (trx) => {
      const before = await readSettings();
      for (const [key, value] of Object.entries(changes)) {
        await trx('app_settings')
          .insert({ key, value: JSON.stringify(value), updated_by: actor.id, updated_at: trx.fn.now() })
          .onConflict('key')
          .merge({ value: JSON.stringify(value), updated_by: actor.id, updated_at: trx.fn.now() });
      }
      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        action: 'settings.updated',
        targetType: 'settings',
        targetId: Object.keys(changes).join(','),
        metadata: { keys: Object.keys(changes), before: Object.fromEntries(Object.keys(changes).map((key) => [key, before[key]])), after: changes },
      }, { trx, req });
      return { ...before, ...changes };
    });
    logger.info({ event: 'settings.updated', actorId: actor.id, keys: Object.keys(changes) }, 'app settings updated');
    return result;
  },

  async assertRegistrationOpen() {
    const settings = await readSettings();
    if (settings.registration_open === false) throw new AppError('Registration is currently closed.', 403, 'REGISTRATION_CLOSED');
  },

  async assertAiEnabled() {
    const settings = await readSettings();
    if (settings.ai_global_enabled === false) throw new AppError('AI features are currently disabled by an administrator.', 403, 'AI_DISABLED');
  },

  async isMaintenanceMode() {
    return (await readSettings()).maintenance_mode === true;
  },

  async isSupportAccessDisabled() {
    return (await readSettings()).support_access_disabled === true;
  },
};

export default settingsService;
