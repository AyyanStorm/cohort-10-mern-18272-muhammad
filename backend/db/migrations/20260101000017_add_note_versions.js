/**
 * P1.5a note version history. Each content/title/folder edit snapshots the
 * previous version; the newest 50 snapshots per note are kept.
 */
export async function up(knex) {
  await knex.schema.createTable('note_versions', (table) => {
    table.increments('id').primary();
    table
      .integer('note_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('notes')
      .onDelete('CASCADE');
    table
      .integer('user_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table.string('title', 255).notNullable().defaultTo('');
    table.text('content').notNullable();
    table.string('folder', 100).nullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());

    table.index(['note_id', 'created_at'], 'idx_note_versions_note_created');
    table.index(['user_id', 'note_id'], 'idx_note_versions_user_note');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('note_versions');
}
