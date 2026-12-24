import { db } from '../config/db.js';

export const twoFactorRepository = {
  async findSecurityById(userId) {
    return db('users')
      .select([
        'id',
        'name',
        'email',
        'role',
        'status',
        'avatar_url',
        'auth_provider',
        'email_verified_at',
        'created_at',
        'token_version',
        'deleted_at',
        'password_hash',
        'two_factor_secret',
        'two_factor_enabled_at',
        'two_factor_last_step',
        'suspended_until',
        'suspended_reason',
      ])
      .where({ id: userId })
      .first();
  },

  async setPendingSecret(userId, encryptedSecret) {
    await db('users')
      .where({ id: userId })
      .update({ two_factor_secret: encryptedSecret, two_factor_last_step: null });
  },

  async enable(userId, step) {
    const now = new Date();
    await db('users')
      .where({ id: userId })
      .update({
        two_factor_enabled_at: now,
        two_factor_last_step: step,
      });
    return now;
  },

  async advanceLastStep(userId, step) {
    const updated = await db('users')
      .where({ id: userId })
      .andWhere((builder) => {
        builder.whereNull('two_factor_last_step').orWhere('two_factor_last_step', '<', step);
      })
      .update({ two_factor_last_step: step });
    return updated > 0;
  },

  async disable(userId) {
    await db.transaction(async (trx) => {
      await trx('users')
        .where({ id: userId })
        .update({
          two_factor_secret: null,
          two_factor_enabled_at: null,
          two_factor_last_step: null,
        });
      await trx('user_backup_codes').where({ user_id: userId }).del();
    });
  },

  async replaceBackupCodes(userId, codeHashes, trx = null) {
    const database = trx ?? db;
    await database('user_backup_codes').where({ user_id: userId }).del();
    if (codeHashes.length > 0) {
      await database('user_backup_codes').insert(
        codeHashes.map((hash) => ({ user_id: userId, code_hash: hash })),
      );
    }
  },

  async countRemainingBackupCodes(userId) {
    const [row] = await db('user_backup_codes')
      .where({ user_id: userId })
      .whereNull('used_at')
      .count({ total: '*' });
    return Number(row?.total ?? 0);
  },

  async consumeBackupCode(userId, codeHash) {
    const updated = await db('user_backup_codes')
      .where({ user_id: userId, code_hash: codeHash })
      .whereNull('used_at')
      .update({ used_at: db.fn.now() });
    return updated > 0;
  },
};

export default twoFactorRepository;
