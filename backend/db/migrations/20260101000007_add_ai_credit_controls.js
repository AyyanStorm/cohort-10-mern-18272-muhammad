/**
 * Store a fingerprint of the sanitised title+content on every note, and record
 * which user a queued job belongs to. Together they let the API skip AI work
 * when nothing changed and enforce a per-user daily cap.
 *
 * Both parts are guarded so the migration can run against a database that
 * already has them (e.g. a developer branch that was migrated twice).
 */
export async function up(knex) {
  if (!(await knex.schema.hasColumn('notes', 'content_hash'))) {
    await knex.schema.alterTable('notes', (table) => {
      table.string('content_hash', 64).nullable();
    });
  }

  if (!(await knex.schema.hasColumn('jobs', 'user_id'))) {
    await knex.schema.alterTable('jobs', (table) => {
      // Plain column, no foreign key: job history should survive a deleted user.
      table.integer('user_id').unsigned().nullable();
      table.index(['user_id', 'type', 'created_at'], 'idx_jobs_user_type_created');
    });
  }
}

export async function down(knex) {
  const [indexes] = await knex.raw(
    "SHOW INDEX FROM jobs WHERE Key_name = 'idx_jobs_user_type_created'",
  );
  if (indexes.length > 0) {
    await knex.schema.alterTable('jobs', (table) => {
      table.dropIndex(['user_id', 'type', 'created_at'], 'idx_jobs_user_type_created');
    });
  }

  if (await knex.schema.hasColumn('jobs', 'user_id')) {
    await knex.schema.alterTable('jobs', (table) => {
      table.dropColumn('user_id');
    });
  }

  if (await knex.schema.hasColumn('notes', 'content_hash')) {
    await knex.schema.alterTable('notes', (table) => {
      table.dropColumn('content_hash');
    });
  }
}
