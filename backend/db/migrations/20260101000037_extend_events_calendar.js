export async function up(knex) {
  if (!(await knex.schema.hasColumn('events', 'recurrence_rule'))) {
    await knex.schema.alterTable('events', (table) => {
      table.string('recurrence_rule', 20).notNullable().defaultTo('none');
      table.date('recurrence_until').nullable();
      table.integer('reminder_minutes').unsigned().nullable();
    });
  }
}

export async function down(knex) {
  if (await knex.schema.hasColumn('events', 'recurrence_rule')) {
    await knex.schema.alterTable('events', (table) => {
      table.dropColumn('recurrence_rule');
      table.dropColumn('recurrence_until');
      table.dropColumn('reminder_minutes');
    });
  }
}
