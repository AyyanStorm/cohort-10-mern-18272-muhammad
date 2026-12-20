export async function up(knex) {
  await knex.schema.createTable('project_views', (table) => {
    table.increments('id').primary();
    table.integer('project_id').unsigned().notNullable()
      .references('id').inTable('projects').onDelete('CASCADE');
    table.integer('user_id').unsigned().notNullable()
      .references('id').inTable('users').onDelete('CASCADE');
    table.integer('workspace_id').unsigned().nullable()
      .references('id').inTable('workspaces').onDelete('CASCADE');
    table.string('name', 80).notNullable();
    table.string('type', 20).notNullable();
    table.text('config').nullable();
    table.boolean('is_default').notNullable().defaultTo(false);
    table.integer('position').notNullable().defaultTo(0);
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
    table.index(['project_id', 'user_id']);
    table.index(['workspace_id']);
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('project_views');
}
