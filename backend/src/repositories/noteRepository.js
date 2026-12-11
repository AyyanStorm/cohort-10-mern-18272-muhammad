import { db } from '../config/db.js';

const COLUMNS = ['id', 'user_id', 'title', 'content', 'created_at', 'updated_at'];

const SORTS = {
  newest: ['created_at', 'desc'],
  oldest: ['created_at', 'asc'],
  title: ['title', 'asc'],
  updated: ['updated_at', 'desc'],
};

function applyFilters(query, { search, from, to }) {
  if (search) {
    const like = `%${search}%`;
    query.andWhere((builder) => {
      builder
        .whereRaw('MATCH(title, content) AGAINST (? IN BOOLEAN MODE)', [search])
        .orWhere('title', 'like', like)
        .orWhere('content', 'like', like);
    });
  }
  if (from) query.andWhere('created_at', '>=', from);
  if (to) query.andWhere('created_at', '<=', to);
  return query;
}

export const noteRepository = {
  async create({ userId, title, content }) {
    const [id] = await db('notes').insert({ user_id: userId, title, content });
    return this.findByIdForUser(id, userId);
  },

  async insertMany(userId, notes) {
    if (notes.length === 0) return [];

    return db.transaction(async (trx) => {
      const ids = [];
      for (const note of notes) {
        const [id] = await trx('notes').insert({
          user_id: userId,
          title: note.title,
          content: note.content,
        });
        ids.push(id);
      }
      return trx('notes').select(COLUMNS).whereIn('id', ids).orderBy('id', 'asc');
    });
  },

  async findById(id) {
    return db('notes').select(COLUMNS).where({ id }).first();
  },

  async findByIdForUser(id, userId) {
    return db('notes').select(COLUMNS).where({ id, user_id: userId }).first();
  },

  async listForUser(userId, filters) {
    const { page = 1, limit = 20, sort = 'newest' } = filters;
    const base = applyFilters(db('notes').where('user_id', userId), filters);

    const [{ total }] = await base.clone().count({ total: 'id' });
    const [column, direction] = SORTS[sort] || SORTS.newest;

    const rows = await base
      .clone()
      .select(COLUMNS)
      .orderBy(column, direction)
      .limit(limit)
      .offset((page - 1) * limit);

    return { rows, total: Number(total) };
  },

  async allForUser(userId) {
    return db('notes').select(COLUMNS).where('user_id', userId).orderBy('created_at', 'asc');
  },

  async updateForUser(id, userId, patch) {
    const affected = await db('notes').where({ id, user_id: userId }).update(patch);
    if (!affected) return null;
    return this.findByIdForUser(id, userId);
  },

  async deleteForUser(id, userId) {
    return db('notes').where({ id, user_id: userId }).del();
  },
};

export default noteRepository;
