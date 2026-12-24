export async function up(knex) {
  if (!(await knex.schema.hasColumn('users', 'two_factor_secret'))) {
    await knex.schema.alterTable('users', (table) => {
      table.text('two_factor_secret').nullable();
      table.timestamp('two_factor_enabled_at').nullable();
      table.bigInteger('two_factor_last_step').nullable();
    });
  }

  if (!(await knex.schema.hasTable('user_backup_codes'))) {
    await knex.schema.createTable('user_backup_codes', (table) => {
      table.increments('id').primary();
      table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.string('code_hash', 64).notNullable();
      table.timestamp('used_at').nullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.index(['user_id', 'used_at'], 'idx_user_backup_codes_user');
      table.unique(['user_id', 'code_hash'], 'uq_user_backup_codes_hash');
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('user_backup_codes');
  if (await knex.schema.hasColumn('users', 'two_factor_secret')) {
    await knex.schema.alterTable('users', (table) => {
      table.dropColumn('two_factor_secret');
      table.dropColumn('two_factor_enabled_at');
      table.dropColumn('two_factor_last_step');
    });
  }
}
