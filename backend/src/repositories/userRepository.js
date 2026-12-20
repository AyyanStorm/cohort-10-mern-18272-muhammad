import { db } from '../config/db.js';

const PUBLIC_COLUMNS = ['id', 'name', 'email', 'role', 'status', 'created_at', 'updated_at'];
// Profile responses also carry the AI preference; auth responses keep their shape.
const PROFILE_COLUMNS = [...PUBLIC_COLUMNS, 'ai_suggestions_enabled', 'suspended_until', 'suspended_reason', 'ai_daily_limit', 'storage_limit_mb'];

export const userRepository = {
  async create({ name, email, passwordHash }) {
    const [id] = await db('users').insert({
      name,
      email: email.toLowerCase(),
      password_hash: passwordHash,
    });
    return this.findById(id);
  },

  async findByEmail(email) {
    return db('users').whereRaw('LOWER(email) = ?', [email.toLowerCase()]).first();
  },

  async findById(id) {
    return db('users').select(PUBLIC_COLUMNS).where({ id }).first();
  },

  // Auth middleware needs the token version to reject JWTs issued before a
  // password reset; kept separate so it never leaks into API responses.
  async findAuthById(id) {
    return db('users')
      .select(['id', 'name', 'email', 'token_version', 'role', 'status', 'suspended_until', 'suspended_reason', 'deleted_at'])
      .where({ id })
      .first();
  },

  // Password reset: new hash and a version bump in one statement, so every JWT
  // signed with the old version stops matching immediately.
  async updatePassword(trx, id, passwordHash) {
    await trx('users')
      .where({ id })
      .update({
        password_hash: passwordHash,
        token_version: trx.raw('token_version + 1'),
      });
  },

  async findProfileById(id) {
    return db('users').select(PROFILE_COLUMNS).where({ id }).first();
  },

  // Only the profile/update path needs the hash; never returned by a route.
  async findByIdWithPassword(id) {
    return db('users')
      .select([...PROFILE_COLUMNS, 'password_hash', 'token_version'])
      .where({ id })
      .first();
  },

  /**
   * Applies a profile patch. `bumpTokenVersion` increments users.token_version
   * in the same UPDATE, which invalidates every JWT issued before it.
   */
  async updateProfile(userId, patch, { bumpTokenVersion = false } = {}) {
    const values = { ...patch };
    if (bumpTokenVersion) {
      values.token_version = db.raw('token_version + 1');
    }
    if (Object.keys(values).length > 0) {
      await db('users').where({ id: userId }).update(values);
    }
    return this.findProfileById(userId);
  },

  async touchLastLogin(id) {
    await db('users').where({ id }).update({ last_login_at: db.fn.now() });
  },

  async updatePreferences(id, patch) {
    if (Object.keys(patch).length === 0) return this.findProfileById(id);
    await db('users').where({ id }).update(patch);
    return this.findProfileById(id);
  },
};

export default userRepository;
