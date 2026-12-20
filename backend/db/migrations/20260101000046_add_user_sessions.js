export async function up(knex) {
  if (!(await knex.schema.hasTable('user_sessions'))) {
    await knex.schema.createTable('user_sessions', (table) => {
      table.increments('id').primary();
      table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.string('jti', 64).notNullable().unique();
      table.timestamp('expires_at').notNullable();
      table.timestamp('revoked_at').nullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.index(['user_id', 'expires_at'], 'idx_user_sessions_user');
    });
  }
}
export async function down(knex) {
  await knex.schema.dropTableIfExists('user_sessions');
}
