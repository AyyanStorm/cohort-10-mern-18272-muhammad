export async function up(knex) {
  const hasRule = await knex.schema.hasColumn('tasks', 'recurrence_rule');
  if (!hasRule) {
    await knex.schema.alterTable('tasks', (table) => {
      table.string('recurrence_rule', 20).nullable();
      table.date('recurrence_until').nullable();
      table.integer('blocked_by_task_id').unsigned().nullable();
      table.foreign('blocked_by_task_id', 'fk_tasks_blocked_by')
        .references('id').inTable('tasks').onDelete('SET NULL');
      table.index(['blocked_by_task_id'], 'idx_tasks_blocked_by');
    });
  }
  const hasParent = await knex.schema.hasColumn('task_checklist_items', 'parent_id');
  if (!hasParent) {
    await knex.schema.alterTable('task_checklist_items', (table) => {
      table.integer('parent_id').unsigned().nullable();
      table.foreign('parent_id', 'fk_task_checklist_parent')
        .references('id').inTable('task_checklist_items').onDelete('CASCADE');
      table.index(['parent_id'], 'idx_task_checklist_parent');
    });
  }
  if (!(await knex.schema.hasTable('task_comments'))) {
    await knex.schema.createTable('task_comments', (table) => {
      table.increments('id').primary();
      table.integer('task_id').unsigned().notNullable()
        .references('id').inTable('tasks').onDelete('CASCADE');
      table.integer('user_id').unsigned().notNullable()
        .references('id').inTable('users').onDelete('CASCADE');
      table.integer('workspace_id').unsigned().nullable()
        .references('id').inTable('workspaces').onDelete('CASCADE');
      table.text('body').notNullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.timestamp('updated_at').notNullable()
        .defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
      table.index(['task_id', 'created_at'], 'idx_task_comments_task');
      table.index(['workspace_id'], 'idx_task_comments_workspace');
    });
  }
  if (!(await knex.schema.hasTable('task_activity'))) {
    await knex.schema.createTable('task_activity', (table) => {
      table.increments('id').primary();
      table.integer('task_id').unsigned().notNullable()
        .references('id').inTable('tasks').onDelete('CASCADE');
      table.integer('user_id').unsigned().notNullable()
        .references('id').inTable('users').onDelete('CASCADE');
      table.integer('workspace_id').unsigned().nullable()
        .references('id').inTable('workspaces').onDelete('CASCADE');
      table.string('action', 60).notNullable();
      table.string('detail', 500).nullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.index(['task_id', 'created_at'], 'idx_task_activity_task');
      table.index(['workspace_id'], 'idx_task_activity_workspace');
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('task_activity');
  await knex.schema.dropTableIfExists('task_comments');
  if (await knex.schema.hasColumn('task_checklist_items', 'parent_id')) {
    await knex.schema.alterTable('task_checklist_items', (table) => {
      table.dropForeign('parent_id', 'fk_task_checklist_parent');
      table.dropColumn('parent_id');
    });
  }
  if (await knex.schema.hasColumn('tasks', 'recurrence_rule')) {
    await knex.schema.alterTable('tasks', (table) => {
      table.dropForeign('blocked_by_task_id', 'fk_tasks_blocked_by');
      table.dropColumn('blocked_by_task_id');
      table.dropColumn('recurrence_rule');
      table.dropColumn('recurrence_until');
    });
  }
}
