/**
 * Note workflow states: pin, favorite, archive and trash.
 *
 * Everything is additive with safe defaults, so existing notes stay visible in
 * All Notes after the migration. `archived_at` / `deleted_at` are nullable
 * timestamps: NULL means "not archived" / "not deleted".
 */

const COLUMNS = {
  is_pinned: (table) => table.boolean('is_pinned').notNullable().defaultTo(false),
  is_favorite: (table) => table.boolean('is_favorite').notNullable().defaultTo(false),
  archived_at: (table) => table.timestamp('archived_at').nullable(),
  deleted_at: (table) => table.timestamp('deleted_at').nullable(),
};

async function hasIndex(knex, name) {
  const [rows] = await knex.raw(
    `SELECT COUNT(*) AS count
       FROM information_schema.statistics
      WHERE table_schema = DATABASE()
        AND table_name = 'notes'
        AND index_name = ?`,
    [name],
  );
  return Number(rows[0].count) > 0;
}

export async function up(knex) {
  for (const [name, add] of Object.entries(COLUMNS)) {
    if (!(await knex.schema.hasColumn('notes', name))) {
      await knex.schema.alterTable('notes', (table) => add(table));
    }
  }

  if (!(await hasIndex(knex, 'idx_notes_workspace'))) {
    await knex.raw(
      'CREATE INDEX idx_notes_workspace ON notes (user_id, deleted_at, archived_at, is_pinned, updated_at)',
    );
  }
  if (!(await hasIndex(knex, 'idx_notes_favorite'))) {
    await knex.raw('CREATE INDEX idx_notes_favorite ON notes (user_id, is_favorite)');
  }
}

export async function down(knex) {
  if (await hasIndex(knex, 'idx_notes_favorite')) {
    await knex.raw('DROP INDEX idx_notes_favorite ON notes');
  }
  if (await hasIndex(knex, 'idx_notes_workspace')) {
    await knex.raw('DROP INDEX idx_notes_workspace ON notes');
  }

  for (const name of Object.keys(COLUMNS).reverse()) {
    if (await knex.schema.hasColumn('notes', name)) {
      await knex.schema.alterTable('notes', (table) => {
        table.dropColumn(name);
      });
    }
  }
}
