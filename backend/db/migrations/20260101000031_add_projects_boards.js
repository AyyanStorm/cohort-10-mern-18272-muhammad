export async function up(knex) {
  await knex.schema.createTable('projects', (table) => {
    table.increments('id').primary();
    table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
    table.integer('workspace_id').unsigned().nullable().references('id').inTable('workspaces').onDelete('CASCADE');
    table.string('name', 120).notNullable();
    table.text('description').nullable();
    table.string('status', 20).notNullable().defaultTo('active');
    table.string('color', 20).nullable();
    table.date('deadline').nullable();
    table.integer('position').unsigned().notNullable().defaultTo(0);
    table.timestamp('archived_at').nullable();
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
    table.index(['user_id', 'workspace_id'], 'idx_projects_user_workspace');
  });

  await knex.schema.createTable('project_columns', (table) => {
    table.increments('id').primary();
    table.integer('project_id').unsigned().notNullable().references('id').inTable('projects').onDelete('CASCADE');
    table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
    table.integer('workspace_id').unsigned().nullable().references('id').inTable('workspaces').onDelete('CASCADE');
    table.string('name', 80).notNullable();
    table.string('color', 20).nullable();
    table.integer('position').unsigned().notNullable().defaultTo(0);
    table.boolean('is_done').notNullable().defaultTo(false);
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
    table.index(['project_id', 'position'], 'idx_project_columns_project');
  });

  await knex.schema.createTable('project_activity', (table) => {
    table.increments('id').primary();
    table.integer('project_id').unsigned().notNullable().references('id').inTable('projects').onDelete('CASCADE');
    table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
    table.string('action', 60).notNullable();
    table.string('detail', 500).nullable();
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.index(['project_id', 'created_at'], 'idx_project_activity_project');
  });

  await knex.schema.alterTable('tasks', (table) => {
    table.integer('project_id').unsigned().nullable().references('id').inTable('projects').onDelete('SET NULL');
    table.integer('board_column_id').unsigned().nullable().references('id').inTable('project_columns').onDelete('SET NULL');
    table.index(['project_id', 'board_column_id'], 'idx_tasks_project_column');
  });
}

export async function down(knex) {
  await knex.schema.alterTable('tasks', (table) => {
    table.dropIndex(['project_id', 'board_column_id'], 'idx_tasks_project_column');
    table.dropForeign(['board_column_id'], 'tasks_board_column_id_foreign');
    table.dropForeign(['project_id'], 'tasks_project_id_foreign');
    table.dropColumn('board_column_id');
    table.dropColumn('project_id');
  });
  await knex.schema.dropTableIfExists('project_activity');
  await knex.schema.dropTableIfExists('project_columns');
  await knex.schema.dropTableIfExists('projects');
}
