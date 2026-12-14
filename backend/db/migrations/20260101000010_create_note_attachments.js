/**
 * Image attachments for notes. Files live on disk under UPLOAD_DIR with a
 * random filename; only metadata is stored here. Deleting a note (or a user)
 * removes its attachment rows through the foreign keys.
 */
export async function up(knex) {
  await knex.schema.createTable('note_attachments', (table) => {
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
    table.string('file_path', 255).notNullable().unique();
    table.string('mime_type', 64).notNullable();
    table.integer('size_bytes').unsigned().notNullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table.index(['note_id'], 'idx_attachments_note');
    table.index(['user_id'], 'idx_attachments_user');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('note_attachments');
}
