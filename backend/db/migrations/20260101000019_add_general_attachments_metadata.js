/**
 * P1.6 Q3: storage-provider abstraction + general note attachments metadata.
 */
export async function up(knex) {
  const hasOriginal = await knex.schema.hasColumn('note_attachments', 'original_name');
  const hasCategory = await knex.schema.hasColumn('note_attachments', 'file_category');
  if (!hasOriginal || !hasCategory) {
    await knex.schema.alterTable('note_attachments', (table) => {
      if (!hasOriginal) table.string('original_name', 255).nullable();
      if (!hasCategory) table.string('file_category', 20).notNullable().defaultTo('image');
    });
  }
}

export async function down(knex) {
  const hasOriginal = await knex.schema.hasColumn('note_attachments', 'original_name');
  const hasCategory = await knex.schema.hasColumn('note_attachments', 'file_category');
  await knex.schema.alterTable('note_attachments', (table) => {
    if (hasOriginal) table.dropColumn('original_name');
    if (hasCategory) table.dropColumn('file_category');
  });
}
