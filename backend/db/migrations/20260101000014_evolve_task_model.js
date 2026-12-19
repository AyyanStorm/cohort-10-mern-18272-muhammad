/**
 * Task model evolution (P1.1):
 * - tasks become standalone-capable: note_id is nullable and keeps its RESTRICT FK
 *   so a note with linked tasks still cannot be permanently deleted.
 * - task-only categories and task-only tags (with a task/tag link table).
 * - tasks.progress stores manual progress (0..100); checklist progress is derived
 *   in the repository/service so completion percentage is always meaningful.
 */

export async function up(knex) {
  await knex.schema.createTable('task_categories', (table) => {
    table.increments('id').primary();
    table
      .integer('user_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table.string('name', 80).notNullable();
    table.string('color', 20).nullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table
      .timestamp('updated_at')
      .notNullable()
      .defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
    table.unique(['user_id', 'name'], 'uq_task_categories_user_name');
    table.index(['user_id'], 'idx_task_categories_user');
  });

  await knex.schema.createTable('task_tags', (table) => {
    table.increments('id').primary();
    table
      .integer('user_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table.string('name', 50).notNullable();
    table.string('color', 20).nullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table
      .timestamp('updated_at')
      .notNullable()
      .defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
    table.unique(['user_id', 'name'], 'uq_task_tags_user_name');
    table.index(['user_id'], 'idx_task_tags_user');
  });

  await knex.schema.alterTable('tasks', (table) => {
    table.dropForeign(['note_id']);
    table.integer('note_id').unsigned().nullable().alter();
  });

  await knex.schema.alterTable('tasks', (table) => {
    table
      .integer('category_id')
      .unsigned()
      .nullable()
      .references('id')
      .inTable('task_categories')
      .onDelete('SET NULL');
    table.integer('progress').unsigned().notNullable().defaultTo(0);
    table.index(['user_id', 'category_id'], 'idx_tasks_user_category');
  });

  await knex.schema.alterTable('tasks', (table) => {
    table.foreign('note_id').references('id').inTable('notes').onDelete('RESTRICT');
  });

  await knex.schema.createTable('task_tag_links', (table) => {
    table
      .integer('task_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('tasks')
      .onDelete('CASCADE');
    table
      .integer('tag_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('task_tags')
      .onDelete('CASCADE');
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table.primary(['task_id', 'tag_id']);
    table.index(['tag_id'], 'idx_task_tag_links_tag');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('task_tag_links');

  await knex.schema.alterTable('tasks', (table) => {
    table.dropForeign(['note_id']);
  });

  await knex.schema.alterTable('tasks', (table) => {
    table.dropForeign(['category_id']);
  });

  await knex.schema.alterTable('tasks', (table) => {
    table.dropIndex(['user_id', 'category_id'], 'idx_tasks_user_category');
  });

  await knex.schema.alterTable('tasks', (table) => {
    table.dropColumn('category_id');
    table.dropColumn('progress');
  });

  // Reverting to required note links cannot represent standalone tasks; drop
  // only rows created without a note so the NOT NULL alter can succeed.
  await knex('tasks').whereNull('note_id').del();

  await knex.schema.alterTable('tasks', (table) => {
    table.integer('note_id').unsigned().notNullable().alter();
  });

  await knex.schema.alterTable('tasks', (table) => {
    table.foreign('note_id').references('id').inTable('notes').onDelete('RESTRICT');
  });

  await knex.schema.dropTableIfExists('task_tags');
  await knex.schema.dropTableIfExists('task_categories');
}
