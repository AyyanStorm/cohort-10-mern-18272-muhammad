import { db } from '../config/db.js';

const PUBLIC_COLUMNS = ['id', 'name', 'email', 'created_at', 'updated_at'];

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
};

export default userRepository;
