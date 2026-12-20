export async function up(knex) {
  await knex.schema.alterTable('folders', (table) => {
    table.string('cover', 20).nullable();
  });
}

export async function down(knex) {
  await knex.schema.alterTable('folders', (table) => {
    table.dropColumn('cover');
  });
}
