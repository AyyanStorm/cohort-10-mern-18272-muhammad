export async function up(knex) {
  await knex.schema.alterTable('notes', (table) => {
    table.integer('sort_order').unsigned().notNullable().defaultTo(0);
  });
}

export async function down(knex) {
  await knex.schema.alterTable('notes', (table) => {
    table.dropColumn('sort_order');
  });
}
