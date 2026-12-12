// Per-user opt-in for AI suggestions. The global AI_ENABLED switch still gates
// everything; this only lets an individual user turn the feature off.

export async function up(knex) {
  await knex.schema.alterTable('users', (table) => {
    table.boolean('ai_suggestions_enabled').notNullable().defaultTo(true);
  });
}

export async function down(knex) {
  await knex.schema.alterTable('users', (table) => {
    table.dropColumn('ai_suggestions_enabled');
  });
}
