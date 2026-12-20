// Nested folders: a folder may belong to another folder of the same user.
// Deleting a parent promotes its direct children to the top level (SET NULL)
// so notes and subfolders are never lost with the deleted folder.
export async function up(knex) {
  await knex.schema.alterTable('folders', (table) => {
    table.integer('parent_id').unsigned().nullable().after('user_id');
    table
      .foreign('parent_id', 'folders_parent_id_foreign')
      .references('id')
      .inTable('folders')
      .onDelete('SET NULL');
    table.index(['user_id', 'parent_id'], 'idx_folders_user_parent');
  });
}

export async function down(knex) {
  await knex.schema.alterTable('folders', (table) => {
    table.dropForeign('parent_id', 'folders_parent_id_foreign');
    table.dropIndex(['user_id', 'parent_id'], 'idx_folders_user_parent');
    table.dropColumn('parent_id');
  });
}
