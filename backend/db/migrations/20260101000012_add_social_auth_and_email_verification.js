/**
 * Social identity linking + email verification.
 *
 * Additive and compatible with existing password accounts:
 * - password_hash becomes nullable because social-only accounts do not have one;
 * - existing password users are grandfathered as verified by the migration;
 * - supabase_user_id is the stable unique identity from Supabase Auth.
 */
async function hasColumn(knex, tableName, columnName) {
  return knex.schema.hasColumn(tableName, columnName);
}

async function hasIndex(knex, tableName, indexName) {
  const [rows] = await knex.raw(
    `SELECT COUNT(*) AS count
       FROM information_schema.statistics
      WHERE table_schema = DATABASE()
        AND table_name = ?
        AND index_name = ?`,
    [tableName, indexName],
  );
  return Number(rows[0].count) > 0;
}

export async function up(knex) {
  if (!(await hasColumn(knex, 'users', 'supabase_user_id'))) {
    await knex.schema.alterTable('users', (table) => {
      table.string('password_hash', 255).nullable().alter();
      table.string('supabase_user_id', 36).nullable();
      table.string('avatar_url', 500).nullable();
      table.string('auth_provider', 32).nullable();
      table.timestamp('email_verified_at').nullable();
    });
  }

  if (!(await hasIndex(knex, 'users', 'idx_users_supabase_user_id'))) {
    await knex.raw('CREATE UNIQUE INDEX idx_users_supabase_user_id ON users (supabase_user_id)');
  }

  // Existing password accounts keep their ability to log in and are treated as
  // verified; only accounts created after this migration start unverified.
  await knex.raw(
    'UPDATE users SET email_verified_at = created_at WHERE email_verified_at IS NULL AND password_hash IS NOT NULL',
  );

  if (!(await knex.schema.hasTable('email_verification_tokens'))) {
    await knex.schema.createTable('email_verification_tokens', (table) => {
      table.increments('id').primary();
      table
        .integer('user_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE');
      table.string('token_hash', 64).notNullable().unique();
      table.timestamp('expires_at').notNullable();
      table.timestamp('used_at').nullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.index(['user_id']);
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('email_verification_tokens');

  if (await hasIndex(knex, 'users', 'idx_users_supabase_user_id')) {
    await knex.raw('DROP INDEX idx_users_supabase_user_id ON users');
  }

  if (await hasColumn(knex, 'users', 'supabase_user_id')) {
    await knex.schema.alterTable('users', (table) => {
      table.dropColumn('email_verified_at');
      table.dropColumn('auth_provider');
      table.dropColumn('avatar_url');
      table.dropColumn('supabase_user_id');
    });
  }

  if (await hasColumn(knex, 'users', 'password_hash')) {
    await knex.raw("UPDATE users SET password_hash = '' WHERE password_hash IS NULL");
    await knex.schema.alterTable('users', (table) => {
      table.string('password_hash', 255).notNullable().alter();
    });
  }
}
