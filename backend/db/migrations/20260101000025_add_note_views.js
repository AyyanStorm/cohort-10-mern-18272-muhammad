export async function up(knex) {
  await knex.schema.createTable('note_views', (table) => {
    table.increments('id').primary();
    table
      .integer('user_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table
      .integer('note_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('notes')
      .onDelete('CASCADE');
    table
      .timestamp('viewed_at')
      .notNullable()
      .defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
    table.unique(['user_id', 'note_id'], 'uq_note_views_user_note');
    table.index(['user_id', 'viewed_at'], 'idx_note_views_user_viewed');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('note_views');
}
