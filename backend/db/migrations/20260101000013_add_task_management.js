/**
 * Task management: tasks always belong to a note and a user; checklist items
 * belong to a task. Notes get a RESTRICT foreign key so a note that still has
 * linked tasks can never be permanently deleted by accident (the service also
 * returns a friendly 409 before hitting the constraint).
 */

export async function up(knex) {
  await knex.schema.createTable('tasks', (table) => {
    table.increments('id').primary();
    table
      .integer('user_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table
      .integer('note_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('notes')
      .onDelete('RESTRICT');
    table.string('title', 255).notNullable();
    table.text('description');
    table.string('status', 20).notNullable().defaultTo('pending');
    table.string('priority', 10).nullable();
    table.date('start_date').nullable();
    table.date('due_date').nullable();
    table.timestamp('completed_at').nullable();
    table.timestamp('archived_at').nullable();
    table.timestamp('deleted_at').nullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table
      .timestamp('updated_at')
      .notNullable()
      .defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
    table.index(['user_id', 'status', 'deleted_at', 'archived_at'], 'idx_tasks_user_state');
    table.index(['note_id'], 'idx_tasks_note');
    table.index(['user_id', 'due_date'], 'idx_tasks_due');
  });

  await knex.schema.createTable('task_checklist_items', (table) => {
    table.increments('id').primary();
    table
      .integer('task_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('tasks')
      .onDelete('CASCADE');
    table.string('title', 255).notNullable();
    table.boolean('is_completed').notNullable().defaultTo(false);
    table.integer('position').notNullable().defaultTo(0);
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table
      .timestamp('updated_at')
      .notNullable()
      .defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
    table.index(['task_id', 'position'], 'idx_task_checklist_order');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('task_checklist_items');
  await knex.schema.dropTableIfExists('tasks');
}
