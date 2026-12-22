/**
 * Phase 5.6 — automation rules, runs and inbound email/share tokens.
 */
export async function up(knex) {
  if (!(await knex.schema.hasTable('automation_rules'))) {
    await knex.schema.createTable('automation_rules', (t) => {
      t.increments('id').primary();
      t.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.string('name', 120).notNullable();
      t.string('trigger_type', 40).notNullable();
      t.json('trigger_config').nullable();
      t.json('conditions').nullable();
      t.json('actions').notNullable();
      t.boolean('enabled').notNullable().defaultTo(true);
      t.timestamp('next_run_at').nullable();
      t.timestamp('last_run_at').nullable();
      t.integer('run_count').notNullable().defaultTo(0);
      t.timestamps(true, true);
      t.index(['user_id', 'enabled'], 'idx_automation_rules_user');
      t.index(['trigger_type', 'enabled', 'next_run_at'], 'idx_automation_rules_due');
    });
  }

  if (!(await knex.schema.hasTable('automation_runs'))) {
    await knex.schema.createTable('automation_runs', (t) => {
      t.increments('id').primary();
      t.integer('rule_id').unsigned().notNullable().references('id').inTable('automation_rules').onDelete('CASCADE');
      t.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.string('trigger_type', 40).notNullable();
      t.string('status', 20).notNullable().defaultTo('success');
      t.json('detail').nullable();
      t.text('error').nullable();
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.index(['rule_id', 'created_at'], 'idx_automation_runs_rule');
      t.index(['user_id', 'created_at'], 'idx_automation_runs_user');
    });
  }

  if (!(await knex.schema.hasTable('inbound_tokens'))) {
    await knex.schema.createTable('inbound_tokens', (t) => {
      t.increments('id').primary();
      t.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.string('label', 100).nullable();
      t.string('token_hash', 64).notNullable().unique();
      t.timestamp('last_used_at').nullable();
      t.timestamp('revoked_at').nullable();
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.index(['user_id', 'revoked_at'], 'idx_inbound_tokens_user');
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('inbound_tokens');
  await knex.schema.dropTableIfExists('automation_runs');
  await knex.schema.dropTableIfExists('automation_rules');
}
