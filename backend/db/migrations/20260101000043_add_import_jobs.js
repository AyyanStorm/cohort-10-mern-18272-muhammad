export async function up(knex) {
  if (!(await knex.schema.hasTable('import_jobs'))) {
    await knex.schema.createTable('import_jobs', (table) => {
      table.increments('id').primary();
      table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.integer('workspace_id').unsigned().nullable().references('id').inTable('workspaces').onDelete('CASCADE');
      table.string('source', 30).notNullable();
      table.string('file_name', 255).notNullable().defaultTo('');
      table.string('status', 20).notNullable().defaultTo('completed');
      table.text('summary_json').nullable();
      table.text('error_message').nullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.timestamp('completed_at').nullable();
      table.index(['user_id', 'created_at'], 'idx_import_jobs_user');
    });
  }
}
export async function down(knex) {
  await knex.schema.dropTableIfExists('import_jobs');
}
