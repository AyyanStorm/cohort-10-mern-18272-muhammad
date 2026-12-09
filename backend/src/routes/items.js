import { Router } from 'express';

import { pool } from '../db.js';

const router = Router();

const COLUMNS = 'id, title, description, completed, created_at, updated_at';
const MAX_TITLE = 255;
const MAX_DESCRIPTION = 2000;

function parseId(raw) {
  const id = Number.parseInt(raw, 10);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function toItem(row) {
  return { ...row, completed: Boolean(row.completed) };
}

function readText(value, { field, max, required = false }) {
  if (value === undefined) return undefined;
  if (value === null) return required ? '' : null;
  if (typeof value !== 'string') {
    const error = new Error(`${field} must be a string`);
    error.status = 400;
    error.publicMessage = error.message;
    throw error;
  }
  const trimmed = value.trim();
  if (required && trimmed.length === 0) {
    const error = new Error(`${field} is required`);
    error.status = 400;
    error.publicMessage = error.message;
    throw error;
  }
  if (trimmed.length > max) {
    const error = new Error(`${field} must be ${max} characters or fewer`);
    error.status = 400;
    error.publicMessage = error.message;
    throw error;
  }
  return trimmed;
}

async function findById(id) {
  const [rows] = await pool.query(`SELECT ${COLUMNS} FROM items WHERE id = ?`, [id]);
  return rows[0] ? toItem(rows[0]) : null;
}

router.get('/', async (req, res) => {
  const { completed } = req.query;
  const filters = [];
  const params = [];

  if (completed === 'true' || completed === 'false') {
    filters.push('completed = ?');
    params.push(completed === 'true' ? 1 : 0);
  }

  const where = filters.length > 0 ? `WHERE ${filters.join(' AND ')}` : '';
  const [rows] = await pool.query(
    `SELECT ${COLUMNS} FROM items ${where} ORDER BY id DESC LIMIT 200`,
    params,
  );
  res.json(rows.map(toItem));
});

router.get('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid id' });

  const item = await findById(id);
  if (!item) return res.status(404).json({ error: 'Item not found' });
  res.json(item);
});

router.post('/', async (req, res) => {
  const title = readText(req.body?.title, { field: 'title', max: MAX_TITLE, required: true });
  const description = readText(req.body?.description, {
    field: 'description',
    max: MAX_DESCRIPTION,
  });

  const [result] = await pool.query('INSERT INTO items (title, description) VALUES (?, ?)', [
    title,
    description || null,
  ]);

  const item = await findById(result.insertId);
  res.status(201).json(item);
});

router.put('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid id' });

  const existing = await findById(id);
  if (!existing) return res.status(404).json({ error: 'Item not found' });

  const updates = [];
  const params = [];

  const title = readText(req.body?.title, { field: 'title', max: MAX_TITLE, required: true });
  if (title !== undefined) {
    updates.push('title = ?');
    params.push(title);
  }

  const description = readText(req.body?.description, {
    field: 'description',
    max: MAX_DESCRIPTION,
  });
  if (description !== undefined) {
    updates.push('description = ?');
    params.push(description || null);
  }

  if (req.body?.completed !== undefined) {
    if (typeof req.body.completed !== 'boolean') {
      return res.status(400).json({ error: 'completed must be a boolean' });
    }
    updates.push('completed = ?');
    params.push(req.body.completed ? 1 : 0);
  }

  if (updates.length === 0) {
    return res.status(400).json({ error: 'No updatable fields provided' });
  }

  params.push(id);
  await pool.query(`UPDATE items SET ${updates.join(', ')} WHERE id = ?`, params);

  res.json(await findById(id));
});

router.delete('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid id' });

  const [result] = await pool.query('DELETE FROM items WHERE id = ?', [id]);
  if (result.affectedRows === 0) return res.status(404).json({ error: 'Item not found' });
  res.status(204).end();
});

export default router;
