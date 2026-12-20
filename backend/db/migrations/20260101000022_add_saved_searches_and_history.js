/**
 * P1.8 advanced search: persisted saved searches and recent search history.
 * Both tables are user-scoped and removed with the owning user.
 */
export async function up(knex) {
  const hasSaved = await knex.schema.hasTable('saved_searches');
  if (!hasSaved) {
    await knex.schema.createTable('saved_searches', (table) => {
      table.increments('id').primary();
      table
        .integer('user_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE');
      table.string('name', 80).notNullable();
      table.string('query', 200).notNullable().defaultTo('');
      table.json('filters').nullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
      table.unique(['user_id', 'name'], 'uq_saved_searches_user_name');
      table.index(['user_id', 'created_at'], 'idx_saved_searches_user_created');
    });
  }

  const hasHistory = await knex.schema.hasTable('search_history');
  if (!hasHistory) {
    await knex.schema.createTable('search_history', (table) => {
      table.increments('id').primary();
      table
        .integer('user_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE');
      table.string('query', 200).notNullable();
      table.json('filters').nullable();
      table.timestamp('searched_at').notNullable().defaultTo(knex.fn.now());
      table.index(['user_id', 'searched_at'], 'idx_search_history_user_searched');
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('search_history');
  await knex.schema.dropTableIfExists('saved_searches');
}
