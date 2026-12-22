/**
 * Phase 5.4 — integration framework (OAuth connection/token vault).
 * Provider adapters remain disabled until real provider credentials exist.
 */
export async function up(knex) {
  if (!(await knex.schema.hasTable('integration_connections'))) {
    await knex.schema.createTable('integration_connections', (t) => {
      t.increments('id').primary();
      t.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.string('provider', 40).notNullable();
      t.string('account_label', 200).nullable();
      t.json('scopes').nullable();
      t.text('encrypted_access_token').nullable();
      t.text('encrypted_refresh_token').nullable();
      t.timestamp('token_expires_at').nullable();
      t.timestamp('connected_at').nullable();
      t.timestamp('revoked_at').nullable();
      t.timestamps(true, true);
      t.unique(['user_id', 'provider'], 'uniq_integration_user_provider');
    });
  }

  if (!(await knex.schema.hasTable('integration_oauth_states'))) {
    await knex.schema.createTable('integration_oauth_states', (t) => {
      t.increments('id').primary();
      t.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.string('provider', 40).notNullable();
      t.string('state_hash', 64).notNullable().unique();
      t.string('redirect_uri', 500).nullable();
      t.timestamp('expires_at').notNullable();
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('integration_oauth_states');
  await knex.schema.dropTableIfExists('integration_connections');
}
