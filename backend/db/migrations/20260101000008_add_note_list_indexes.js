/**
 * The notes list is always scoped to one user and ordered by either updated_at
 * or created_at. A single-column index on user_id made MySQL filter correctly
 * but then sort the matching rows (Using filesort); a composite index lets it
 * read the first page straight off the index.
 */
export async function up(knex) {
  const [rows] = await knex.raw(
    "SELECT DISTINCT INDEX_NAME AS name FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notes'",
  );
  const existing = new Set(rows.map((row) => row.name));

  if (!existing.has('idx_notes_user_updated')) {
    await knex.raw('CREATE INDEX idx_notes_user_updated ON notes (user_id, updated_at)');
  }
  if (!existing.has('idx_notes_user_created')) {
    await knex.raw('CREATE INDEX idx_notes_user_created ON notes (user_id, created_at)');
  }
}

export async function down(knex) {
  const [rows] = await knex.raw(
    "SELECT DISTINCT INDEX_NAME AS name FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notes'",
  );
  const existing = new Set(rows.map((row) => row.name));

  if (existing.has('idx_notes_user_created')) {
    await knex.raw('DROP INDEX idx_notes_user_created ON notes');
  }
  if (existing.has('idx_notes_user_updated')) {
    await knex.raw('DROP INDEX idx_notes_user_updated ON notes');
  }
}
