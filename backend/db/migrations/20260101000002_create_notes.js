export async function up(knex) {
  await knex.schema.createTable('notes', (table) => {
    table.increments('id').primary();
    table
      .integer('user_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table.string('title', 255).notNullable();
    table.text('content', 'longtext');
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table
      .timestamp('updated_at')
      .notNullable()
      .defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
    table.index(['user_id'], 'idx_notes_user');
  });

  await knex.raw('CREATE FULLTEXT INDEX ft_notes_search ON notes (title, content)');
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('notes');
}
