export async function up(knex) {
  await knex.schema.alterTable('folders', (table) => {
    table.string('color', 20).nullable();
    table.string('icon', 20).nullable();
    table.boolean('pinned').notNullable().defaultTo(false);
    table.boolean('favorite').notNullable().defaultTo(false);
  });

  await knex.schema.alterTable('tags', (table) => {
    table.string('color', 20).nullable();
  });
}

export async function down(knex) {
  await knex.schema.alterTable('tags', (table) => {
    table.dropColumn('color');
  });

  await knex.schema.alterTable('folders', (table) => {
    table.dropColumn('favorite');
    table.dropColumn('pinned');
    table.dropColumn('icon');
    table.dropColumn('color');
  });
}
