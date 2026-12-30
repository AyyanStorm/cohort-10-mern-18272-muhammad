import { db } from '../config/db.js';

export const sessionRepository = {
  async create({ userId, jti, expiresAt }, trx = null) {
    const database = trx ?? db;
    await database('user_sessions')
      .insert({ user_id: userId, jti, expires_at: expiresAt })
      .onConflict('jti')
      .ignore();
  },

  async isActive({ userId, jti }) {
    const row = await db('user_sessions')
      .where({ jti, user_id: userId })
      .whereNull('revoked_at')
      .andWhere('expires_at', '>', new Date())
      .first('id');
    return Boolean(row);
  },

  async rotate({ userId, oldJti, oldExpiresAt, newJti, newExpiresAt }) {
    return db.transaction(async (trx) => {
      const updated = await trx('user_sessions')
        .where({ jti: oldJti, user_id: userId })
        .whereNull('revoked_at')
        .update({ revoked_at: trx.fn.now() });
      if (!updated) return false;
      await trx('revoked_tokens')
        .insert({ jti: oldJti, user_id: userId, expires_at: oldExpiresAt })
        .onConflict('jti')
        .ignore();
      await trx('user_sessions').insert({ user_id: userId, jti: newJti, expires_at: newExpiresAt });
      return true;
    });
  },

  async revokeByJti(jti) {
    await db('user_sessions').where({ jti }).whereNull('revoked_at').update({ revoked_at: db.fn.now() });
  },

  async revokeAllForUser(userId, trx = null) {
    const database = trx ?? db;
    const now = new Date();
    const sessions = await database('user_sessions')
      .where({ user_id: userId })
      .whereNull('revoked_at')
      .andWhere('expires_at', '>', now)
      .select('jti', 'expires_at');
    if (sessions.length > 0) {
      await database('revoked_tokens')
        .insert(sessions.map((session) => ({ jti: session.jti, user_id: userId, expires_at: session.expires_at })))
        .onConflict('jti')
        .ignore();
    }
    await database('user_sessions').where({ user_id: userId }).whereNull('revoked_at').update({ revoked_at: now });
    return sessions.length;
  },

  async countActiveForUser(userId) {
    const [row] = await db('user_sessions')
      .where({ user_id: userId })
      .whereNull('revoked_at')
      .andWhere('expires_at', '>', new Date())
      .count({ total: '*' });
    return Number(row?.total ?? 0);
  },
};

export default sessionRepository;
