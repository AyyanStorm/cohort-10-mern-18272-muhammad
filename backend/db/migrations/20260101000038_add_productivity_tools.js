export async function up(knex) {
  if (!(await knex.schema.hasTable('focus_sessions'))) {
    await knex.schema.createTable('focus_sessions', (table) => {
      table.increments('id').primary();
      table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.integer('workspace_id').unsigned().nullable().references('id').inTable('workspaces').onDelete('CASCADE');
      table.integer('task_id').unsigned().nullable().references('id').inTable('tasks').onDelete('SET NULL');
      table.integer('note_id').unsigned().nullable().references('id').inTable('notes').onDelete('SET NULL');
      table.string('label', 120).nullable();
      table.integer('duration_minutes').unsigned().notNullable();
      table.timestamp('started_at').notNullable();
      table.timestamp('ended_at').nullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.index(['user_id', 'started_at'], 'idx_focus_user_started');
      table.index(['workspace_id'], 'idx_focus_workspace');
    });
  }
  if (!(await knex.schema.hasTable('habits'))) {
    await knex.schema.createTable('habits', (table) => {
      table.increments('id').primary();
      table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.integer('workspace_id').unsigned().nullable().references('id').inTable('workspaces').onDelete('CASCADE');
      table.string('name', 120).notNullable();
      table.string('color', 20).notNullable().defaultTo('orange');
      table.boolean('archived').notNullable().defaultTo(false);
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.timestamp('updated_at').notNullable().defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
      table.index(['user_id', 'archived'], 'idx_habits_user');
      table.index(['workspace_id'], 'idx_habits_workspace');
    });
  }
  if (!(await knex.schema.hasTable('habit_logs'))) {
    await knex.schema.createTable('habit_logs', (table) => {
      table.increments('id').primary();
      table.integer('habit_id').unsigned().notNullable().references('id').inTable('habits').onDelete('CASCADE');
      table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.integer('workspace_id').unsigned().nullable().references('id').inTable('workspaces').onDelete('CASCADE');
      table.date('log_date').notNullable();
      table.timestamp('completed_at').notNullable().defaultTo(knex.fn.now());
      table.unique(['habit_id', 'log_date'], 'uniq_habit_log_date');
      table.index(['user_id', 'log_date'], 'idx_habit_logs_user_date');
    });
  }
  if (!(await knex.schema.hasTable('journal_entries'))) {
    await knex.schema.createTable('journal_entries', (table) => {
      table.increments('id').primary();
      table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.integer('workspace_id').unsigned().nullable().references('id').inTable('workspaces').onDelete('CASCADE');
      table.date('entry_date').notNullable();
      table.integer('mood').unsigned().nullable();
      table.integer('energy').unsigned().nullable();
      table.text('gratitude').nullable();
      table.text('highlights').nullable();
      table.text('notes').nullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.timestamp('updated_at').notNullable().defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
      table.unique(['user_id', 'workspace_id', 'entry_date'], 'uniq_journal_user_date');
      table.index(['user_id', 'entry_date'], 'idx_journal_user_date');
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('journal_entries');
  await knex.schema.dropTableIfExists('habit_logs');
  await knex.schema.dropTableIfExists('habits');
  await knex.schema.dropTableIfExists('focus_sessions');
}
