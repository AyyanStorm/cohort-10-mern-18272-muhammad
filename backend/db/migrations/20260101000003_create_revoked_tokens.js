export async function up(knex) {
  await knex.schema.createTable('revoked_tokens', (table) => {
    table.increments('id').primary();
    table.string('jti', 64).notNullable().unique();
    table
      .integer('user_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table.timestamp('expires_at').notNullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table.index(['expires_at'], 'idx_revoked_expiry');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('revoked_tokens');
}
