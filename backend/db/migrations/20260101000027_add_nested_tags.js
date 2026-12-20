export async function up(knex) {
  await knex.schema.alterTable('tags', (table) => {
    table
      .integer('parent_id')
      .unsigned()
      .nullable()
      .references('id')
      .inTable('tags')
      .onDelete('SET NULL');
    table.index(['parent_id'], 'idx_tags_parent');
  });
}

export async function down(knex) {
  await knex.schema.alterTable('tags', (table) => {
    table.dropIndex(['parent_id'], 'idx_tags_parent');
    table.dropForeign('parent_id', 'tags_parent_id_foreign');
    table.dropColumn('parent_id');
  });
}
