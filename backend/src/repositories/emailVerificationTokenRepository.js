import { db } from '../config/db.js';

export const emailVerificationTokenRepository = {
  async create({ userId, tokenHash, expiresAt }, trx = db) {
    const [id] = await trx('email_verification_tokens').insert({
      user_id: userId,
      token_hash: tokenHash,
      expires_at: expiresAt,
    });
    return id;
  },

  async findUsableByHash(tokenHash, now = new Date()) {
    return db('email_verification_tokens')
      .where({ token_hash: tokenHash })
      .whereNull('used_at')
      .andWhere('expires_at', '>', now)
      .first();
  },

  async consume(id, trx = db, now = new Date()) {
    const affected = await trx('email_verification_tokens')
      .where({ id })
      .whereNull('used_at')
      .update({ used_at: now });
    return affected === 1;
  },

  async invalidateForUser(userId, trx = db, now = new Date()) {
    return trx('email_verification_tokens')
      .where({ user_id: userId })
      .whereNull('used_at')
      .update({ used_at: now });
  },

  async removeExpired(now = new Date()) {
    return db('email_verification_tokens').where('expires_at', '<', now).del();
  },

  runInTransaction(fn) {
    return db.transaction(fn);
  },
};

export default emailVerificationTokenRepository;
