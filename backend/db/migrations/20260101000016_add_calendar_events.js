/**
 * P1.3 Calendar foundation:
 * - events owned by a user, optional task/note links (SET NULL on delete)
 * - all-day flag, UTC start/end instants plus original IANA timezone
 * - simple display colour token used by the calendar UI
 */
export async function up(knex) {
  await knex.schema.createTable('events', (table) => {
    table.increments('id').primary();
    table
      .integer('user_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table
      .integer('task_id')
      .unsigned()
      .nullable()
      .references('id')
      .inTable('tasks')
      .onDelete('SET NULL');
    table
      .integer('note_id')
      .unsigned()
      .nullable()
      .references('id')
      .inTable('notes')
      .onDelete('SET NULL');
    table.string('title', 255).notNullable();
    table.text('description').nullable();
    table.string('location', 255).nullable();
    table.dateTime('start_at').notNullable();
    table.dateTime('end_at').notNullable();
    table.boolean('all_day').notNullable().defaultTo(false);
    table.string('timezone', 64).notNullable().defaultTo('UTC');
    table.string('color', 32).notNullable().defaultTo('orange');
    table.timestamps(true, true);

    table.index(['user_id', 'start_at'], 'idx_events_user_start');
    table.index(['user_id', 'end_at'], 'idx_events_user_end');
    table.index(['user_id', 'task_id'], 'idx_events_user_task');
    table.index(['user_id', 'note_id'], 'idx_events_user_note');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('events');
}
