/**
 * Password reset: single-use tokens that are only stored as a SHA-256 hash, and
 * a per-user token version so a reset can invalidate every JWT already handed
 * out (a stateless JWT cannot be revoked any other way).
 */
export async function up(knex) {
  await knex.schema.createTable('password_reset_tokens', (table) => {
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
    table.index(['user_id', 'expires_at'], 'idx_reset_tokens_user');
  });

  await knex.schema.alterTable('users', (table) => {
    // Bumped on password reset; existing JWTs carry the version they were
    // signed with and stop matching.
    table.integer('token_version').unsigned().notNullable().defaultTo(0);
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('password_reset_tokens');
  await knex.schema.alterTable('users', (table) => {
    table.dropColumn('token_version');
  });
}
