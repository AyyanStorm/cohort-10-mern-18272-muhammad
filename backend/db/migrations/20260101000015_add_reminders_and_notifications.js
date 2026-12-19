/**
 * P1.2 notification foundation (decisions Q9):
 * - per-user notification preferences (channels, quiet hours, timezone, summaries)
 * - reminders for tasks/notes or standalone, with repeat rules
 * - in-app notification center with read state, snooze and dedupe keys
 * - delivery log per channel (email stays blocked behind the verified-domain flag)
 */

export async function up(knex) {
  await knex.schema.createTable('notification_preferences', (table) => {
    table
      .integer('user_id')
      .unsigned()
      .primary()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table.boolean('in_app_enabled').notNullable().defaultTo(true);
    table.boolean('browser_enabled').notNullable().defaultTo(false);
    table.boolean('email_enabled').notNullable().defaultTo(false);
    table.boolean('push_enabled').notNullable().defaultTo(false);
    table.boolean('quiet_hours_enabled').notNullable().defaultTo(false);
    table.string('quiet_hours_start', 5).notNullable().defaultTo('22:00');
    table.string('quiet_hours_end', 5).notNullable().defaultTo('07:00');
    table.string('timezone', 64).notNullable().defaultTo('UTC');
    table.boolean('task_due_reminders_enabled').notNullable().defaultTo(false);
    table.boolean('daily_summary_enabled').notNullable().defaultTo(false);
    table.boolean('weekly_summary_enabled').notNullable().defaultTo(false);
    table.string('summary_time', 5).notNullable().defaultTo('08:00');
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table
      .timestamp('updated_at')
      .notNullable()
      .defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
  });

  await knex.schema.createTable('reminders', (table) => {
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
      .onDelete('CASCADE');
    table
      .integer('note_id')
      .unsigned()
      .nullable()
      .references('id')
      .inTable('notes')
      .onDelete('CASCADE');
    table.string('title', 255).notNullable();
    table.text('message').nullable();
    table.dateTime('remind_at').notNullable();
    table.string('timezone', 64).notNullable().defaultTo('UTC');
    table.string('repeat_rule', 20).notNullable().defaultTo('none');
    table.date('repeat_until').nullable();
    // JSON-encoded array of channel names: in_app, browser, email, push.
    table.text('channels').notNullable();
    table.boolean('is_active').notNullable().defaultTo(true);
    table.dateTime('last_fired_at').nullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table
      .timestamp('updated_at')
      .notNullable()
      .defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
    table.index(['user_id', 'is_active', 'remind_at'], 'idx_reminders_user_active_at');
    table.index(['task_id'], 'idx_reminders_task');
    table.index(['note_id'], 'idx_reminders_note');
  });

  await knex.schema.createTable('notifications', (table) => {
    table.increments('id').primary();
    table
      .integer('user_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table
      .integer('reminder_id')
      .unsigned()
      .nullable()
      .references('id')
      .inTable('reminders')
      .onDelete('SET NULL');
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
    table.string('type', 30).notNullable().defaultTo('reminder');
    table.string('title', 255).notNullable();
    table.text('body').nullable();
    // JSON-encoded metadata (never includes private note content).
    table.text('metadata').nullable();
    // JSON-encoded intended channels for this notification.
    table.text('channels').nullable();
    table.string('dedupe_key', 150).nullable();
    table.dateTime('read_at').nullable();
    table.dateTime('snoozed_until').nullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table
      .timestamp('updated_at')
      .notNullable()
      .defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
    table.unique(['user_id', 'dedupe_key'], 'uq_notifications_user_dedupe');
    table.index(['user_id', 'created_at'], 'idx_notifications_user_created');
    table.index(['user_id', 'read_at'], 'idx_notifications_user_read');
    table.index(['task_id'], 'idx_notifications_task');
  });

  await knex.schema.createTable('notification_deliveries', (table) => {
    table.increments('id').primary();
    table
      .integer('notification_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('notifications')
      .onDelete('CASCADE');
    table.string('channel', 20).notNullable();
    table.string('status', 30).notNullable();
    table.string('detail', 255).nullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table
      .timestamp('updated_at')
      .notNullable()
      .defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
    table.unique(['notification_id', 'channel'], 'uq_notification_delivery_channel');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('notification_deliveries');
  await knex.schema.dropTableIfExists('notifications');
  await knex.schema.dropTableIfExists('reminders');
  await knex.schema.dropTableIfExists('notification_preferences');
}
