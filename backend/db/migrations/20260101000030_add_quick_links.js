export async function up(knex) {
  await knex.schema.createTable('quick_links', (table) => {
    table.increments('id').primary();
    table
      .integer('user_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table
      .integer('workspace_id')
      .unsigned()
      .nullable()
      .references('id')
      .inTable('workspaces')
      .onDelete('CASCADE');
    table.string('label', 80).notNullable();
    table.string('url', 1000).notNullable();
    table.integer('sort_order').unsigned().notNullable().defaultTo(0);
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
    table.index(['user_id', 'workspace_id'], 'idx_quick_links_user_workspace');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('quick_links');
}
