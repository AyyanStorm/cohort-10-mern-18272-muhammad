import { db } from '../config/db.js';

export const tokenRepository = {
  async revoke({ jti, userId, expiresAt }) {
    await db('revoked_tokens')
      .insert({ jti, user_id: userId, expires_at: expiresAt })
      .onConflict('jti')
      .ignore();
  },

  async isRevoked(jti) {
    const row = await db('revoked_tokens').where({ jti }).first('id');
    return Boolean(row);
  },

  async removeExpired(now = new Date()) {
    return db('revoked_tokens').where('expires_at', '<', now).del();
  },
};

export default tokenRepository;
