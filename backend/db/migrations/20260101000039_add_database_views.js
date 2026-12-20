export async function up(knex) {
  if (!(await knex.schema.hasTable('database_views'))) {
    await knex.schema.createTable('database_views', (table) => {
      table.increments('id').primary();
      table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.integer('workspace_id').unsigned().nullable().references('id').inTable('workspaces').onDelete('CASCADE');
      table.string('name', 100).notNullable();
      table.string('view_type', 20).notNullable().defaultTo('table');
      table.text('filters_json').nullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.timestamp('updated_at').notNullable().defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
      table.unique(['user_id', 'workspace_id', 'name'], 'uniq_database_views_name');
      table.index(['user_id', 'updated_at'], 'idx_database_views_user');
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('database_views');
}
