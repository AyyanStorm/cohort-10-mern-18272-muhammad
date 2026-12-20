export async function up(knex) {
  await knex.schema.alterTable('notes', (table) => {
    table.string('color', 20).nullable();
  });
}

export async function down(knex) {
  await knex.schema.alterTable('notes', (table) => {
    table.dropColumn('color');
  });
}
