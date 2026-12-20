/**
 * P1.5b note templates, private-note lock hash and DOCX export support.
 */
export async function up(knex) {
  const hasLock = await knex.schema.hasColumn('notes', 'lock_password_hash');
  if (!hasLock) {
    await knex.schema.alterTable('notes', (table) => {
      table.string('lock_password_hash', 255).nullable();
    });
  }

  const hasTemplates = await knex.schema.hasTable('note_templates');
  if (!hasTemplates) {
    await knex.schema.createTable('note_templates', (table) => {
      table.increments('id').primary();
      table
        .integer('user_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE');
      table.string('name', 100).notNullable();
      table.string('title', 255).notNullable().defaultTo('');
      table.text('content').notNullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
      table.index(['user_id', 'updated_at'], 'idx_note_templates_user_updated');
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('note_templates');
  const hasLock = await knex.schema.hasColumn('notes', 'lock_password_hash');
  if (hasLock) {
    await knex.schema.alterTable('notes', (table) => {
      table.dropColumn('lock_password_hash');
    });
  }
}
