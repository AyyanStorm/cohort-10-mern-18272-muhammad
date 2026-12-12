// AI foundations: organisation primitives (tags, folders) plus the column set an
// AI enrichment pass will write into, and a durable job queue table.
// Nothing here calls a model provider; this migration only prepares storage.

export async function up(knex) {
  await knex.schema.createTable('folders', (table) => {
    table.increments('id').primary();
    table
      .integer('user_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table.string('name', 100).notNullable();
    table.unique(['user_id', 'name']);
  });

  await knex.schema.createTable('tags', (table) => {
    table.increments('id').primary();
    table
      .integer('user_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table.string('name', 50).notNullable();
    table.unique(['user_id', 'name']);
  });

  await knex.schema.createTable('note_tags', (table) => {
    table
      .integer('note_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('notes')
      .onDelete('CASCADE');
    table
      .integer('tag_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('tags')
      .onDelete('CASCADE');
    table.primary(['note_id', 'tag_id']);
  });

  await knex.schema.alterTable('notes', (table) => {
    table
      .integer('folder_id')
      .unsigned()
      .nullable()
      .references('id')
      .inTable('folders')
      .onDelete('SET NULL');
    table.index(['folder_id'], 'idx_notes_folder');

    // AI enrichment placeholders. 'disabled' keeps every existing note explicitly
    // out of the pipeline until the feature is switched on for it.
    table.enu('ai_status', ['pending', 'done', 'failed', 'disabled']).notNullable().defaultTo('disabled');
    table.string('ai_title', 255).nullable();
    table.string('ai_folder_suggestion', 100).nullable();
    table.text('ai_summary').nullable();
    table.json('ai_tags').nullable();
    table.index(['ai_status'], 'idx_notes_ai_status');
  });

  await knex.schema.createTable('jobs', (table) => {
    table.increments('id').primary();
    table.string('type', 50).notNullable();
    table.json('payload').nullable();
    table.enu('status', ['queued', 'running', 'done', 'failed']).notNullable().defaultTo('queued');
    table.integer('attempts').notNullable().defaultTo(0);
    table.timestamp('run_after').notNullable().defaultTo(knex.fn.now());
    table.text('last_error').nullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table
      .timestamp('updated_at')
      .notNullable()
      .defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
    table.index(['status', 'run_after'], 'idx_jobs_status_run_after');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('jobs');

  await knex.schema.alterTable('notes', (table) => {
    table.dropIndex(['ai_status'], 'idx_notes_ai_status');
    table.dropIndex(['folder_id'], 'idx_notes_folder');
    table.dropColumn('ai_tags');
    table.dropColumn('ai_summary');
    table.dropColumn('ai_folder_suggestion');
    table.dropColumn('ai_title');
    table.dropColumn('ai_status');
    table.dropColumn('folder_id');
  });

  await knex.schema.dropTableIfExists('note_tags');
  await knex.schema.dropTableIfExists('tags');
  await knex.schema.dropTableIfExists('folders');
}
