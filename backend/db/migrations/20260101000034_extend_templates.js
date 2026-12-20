export async function up(knex) {
  if (!(await knex.schema.hasColumn('note_templates', 'kind'))) {
    await knex.schema.alterTable('note_templates', (table) => {
      table.string('kind', 20).notNullable().defaultTo('note');
      table.string('description', 255).nullable();
      table.text('data').nullable();
      table.index(['user_id', 'kind'], 'idx_note_templates_kind');
    });
  }
}

export async function down(knex) {
  if (await knex.schema.hasColumn('note_templates', 'kind')) {
    await knex.schema.alterTable('note_templates', (table) => {
      table.dropIndex(['user_id', 'kind'], 'idx_note_templates_kind');
      table.dropColumn('kind');
      table.dropColumn('description');
      table.dropColumn('data');
    });
  }
}
