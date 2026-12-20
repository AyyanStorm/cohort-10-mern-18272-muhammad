export async function up(knex) {
  if (!(await knex.schema.hasTable('transcripts'))) {
    await knex.schema.createTable('transcripts', (table) => {
      table.increments('id').primary();
      table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.integer('workspace_id').unsigned().nullable().references('id').inTable('workspaces').onDelete('CASCADE');
      table.integer('note_id').unsigned().nullable().references('id').inTable('notes').onDelete('SET NULL');
      table.integer('attachment_id').unsigned().nullable().references('id').inTable('note_attachments').onDelete('CASCADE');
      table.string('title', 160).nullable();
      table.string('language', 20).notNullable().defaultTo('en');
      table.string('provider', 30).nullable();
      table.string('status', 20).notNullable().defaultTo('ready');
      table.longtext('content').nullable();
      table.longtext('segments_json').nullable();
      table.integer('duration_seconds').unsigned().nullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.timestamp('updated_at').notNullable().defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
      table.index(['user_id', 'note_id'], 'idx_transcripts_user_note');
      table.index(['user_id', 'attachment_id'], 'idx_transcripts_user_attachment');
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('transcripts');
}
