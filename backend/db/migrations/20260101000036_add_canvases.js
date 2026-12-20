export async function up(knex) {
  if (!(await knex.schema.hasTable('canvases'))) {
    await knex.schema.createTable('canvases', (table) => {
      table.increments('id').primary();
      table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.integer('workspace_id').unsigned().nullable().references('id').inTable('workspaces').onDelete('CASCADE');
      table.string('name', 120).notNullable();
      table.string('description', 255).nullable();
      table.text('data_json').nullable();
      table.integer('project_id').unsigned().nullable().references('id').inTable('projects').onDelete('SET NULL');
      table.integer('note_id').unsigned().nullable().references('id').inTable('notes').onDelete('SET NULL');
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.timestamp('updated_at').notNullable().defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
      table.index(['user_id', 'updated_at'], 'idx_canvases_user_updated');
      table.index(['workspace_id'], 'idx_canvases_workspace');
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('canvases');
}
