/**
 * Phase 5.5 — scoped API keys and signed webhook subscriptions/deliveries.
 */
export async function up(knex) {
  if (!(await knex.schema.hasTable('api_keys'))) {
    await knex.schema.createTable('api_keys', (t) => {
      t.increments('id').primary();
      t.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.string('name', 100).notNullable();
      t.string('key_prefix', 20).notNullable();
      t.string('key_hash', 64).notNullable().unique();
      t.json('scopes').notNullable();
      t.timestamp('last_used_at').nullable();
      t.timestamp('expires_at').nullable();
      t.timestamp('revoked_at').nullable();
      t.timestamps(true, true);
      t.index(['user_id', 'revoked_at'], 'idx_api_keys_user');
    });
  }

  if (!(await knex.schema.hasTable('webhook_subscriptions'))) {
    await knex.schema.createTable('webhook_subscriptions', (t) => {
      t.increments('id').primary();
      t.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.string('url', 2048).notNullable();
      t.string('description', 200).nullable();
      t.string('secret', 128).notNullable();
      t.json('events').notNullable();
      t.boolean('active').notNullable().defaultTo(true);
      t.timestamp('last_triggered_at').nullable();
      t.timestamps(true, true);
      t.index(['user_id', 'active'], 'idx_webhook_subs_user');
    });
  }

  if (!(await knex.schema.hasTable('webhook_deliveries'))) {
    await knex.schema.createTable('webhook_deliveries', (t) => {
      t.increments('id').primary();
      t.integer('subscription_id').unsigned().notNullable().references('id').inTable('webhook_subscriptions').onDelete('CASCADE');
      t.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.string('event', 80).notNullable();
      t.longtext('payload').notNullable();
      t.string('status', 20).notNullable().defaultTo('pending');
      t.integer('attempts').notNullable().defaultTo(0);
      t.integer('last_status_code').nullable();
      t.text('last_error').nullable();
      t.timestamp('delivered_at').nullable();
      t.timestamps(true, true);
      t.index(['subscription_id', 'created_at'], 'idx_webhook_deliveries_sub');
      t.index(['status', 'attempts'], 'idx_webhook_deliveries_retry');
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('webhook_deliveries');
  await knex.schema.dropTableIfExists('webhook_subscriptions');
  await knex.schema.dropTableIfExists('api_keys');
}
