import { db } from '../config/db.js';

export const passwordResetTokenRepository = {
  async create({ userId, tokenHash, expiresAt }, trx = db) {
    const [id] = await trx('password_reset_tokens').insert({
      user_id: userId,
      token_hash: tokenHash,
      expires_at: expiresAt,
    });
    return id;
  },

  async findUsableByHash(tokenHash, now = new Date()) {
    return db('password_reset_tokens')
      .where({ token_hash: tokenHash })
      .whereNull('used_at')
      .andWhere('expires_at', '>', now)
      .first();
  },

  async findAnyByHash(tokenHash) {
    return db('password_reset_tokens').where({ token_hash: tokenHash }).first();
  },

  /**
   * Marks one token used, but only if it was still unused. Returns whether this
   * call is the one that used it, so two simultaneous resets cannot both win.
   */
  async consume(id, trx = db, now = new Date()) {
    const affected = await trx('password_reset_tokens')
      .where({ id })
      .whereNull('used_at')
      .update({ used_at: now });
    return affected === 1;
  },

  async invalidateForUser(userId, trx = db, now = new Date()) {
    return trx('password_reset_tokens').where({ user_id: userId }).whereNull('used_at').update({
      used_at: now,
    });
  },

  async removeExpired(now = new Date()) {
    return db('password_reset_tokens').where('expires_at', '<', now).del();
  },

  runInTransaction(fn) {
    return db.transaction(fn);
  },
};

export default passwordResetTokenRepository;
