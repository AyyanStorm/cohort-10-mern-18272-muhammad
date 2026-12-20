/**
 * P1.10: Universal Inbox capture records and per-day daily goals.
 */
export async function up(knex) {
  if (!(await knex.schema.hasTable('inbox_items'))) {
    await knex.schema.createTable('inbox_items', (table) => {
      table.increments('id').primary();
      table
        .integer('user_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE');
      table.string('type', 20).notNullable();
      table.string('title', 255).nullable();
      table.text('content').nullable();
      table.string('url', 2048).nullable();
      table.string('file_path', 255).nullable();
      table.string('file_name', 255).nullable();
      table.string('file_mime', 150).nullable();
      table.integer('file_size').unsigned().nullable();
      table.string('file_category', 20).nullable();
      table.string('status', 20).notNullable().defaultTo('pending');
      table.string('organized_target', 20).nullable();
      table.integer('organized_id').unsigned().nullable();
      table.timestamp('organized_at').nullable();
      table.timestamps(true, true);
      table.index(['user_id', 'status', 'created_at'], 'idx_inbox_user_status_created');
      table.index(['user_id', 'type'], 'idx_inbox_user_type');
    });
  }

  if (!(await knex.schema.hasTable('daily_goals'))) {
    await knex.schema.createTable('daily_goals', (table) => {
      table.increments('id').primary();
      table
        .integer('user_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE');
      table.date('goal_date').notNullable();
      table.string('title', 255).notNullable();
      table.boolean('completed').notNullable().defaultTo(false);
      table.timestamps(true, true);
      table.index(['user_id', 'goal_date'], 'idx_goals_user_date');
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('daily_goals');
  await knex.schema.dropTableIfExists('inbox_items');
}
