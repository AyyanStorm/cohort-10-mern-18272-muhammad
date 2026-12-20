export async function up(knex) {
  const hasColumn = async (table, column) => knex.schema.hasColumn(table, column);
  const add = async (table, column, builder) => { if (!(await hasColumn(table, column))) await knex.schema.alterTable(table, builder); };

  await add('users', 'role', (t) => t.enu('role', ['user', 'moderator', 'admin', 'super_admin']).notNullable().defaultTo('user'));
  await add('users', 'status', (t) => t.enu('status', ['active', 'suspended', 'deleted']).notNullable().defaultTo('active'));
  await add('users', 'suspended_until', (t) => t.timestamp('suspended_until').nullable());
  await add('users', 'suspended_reason', (t) => t.string('suspended_reason', 500).nullable());
  await add('users', 'last_login_at', (t) => t.timestamp('last_login_at').nullable());
  await add('users', 'deleted_at', (t) => t.timestamp('deleted_at').nullable());
  await add('users', 'ai_daily_limit', (t) => t.integer('ai_daily_limit').nullable());
  await add('users', 'storage_limit_mb', (t) => t.integer('storage_limit_mb').nullable());
  await add('users', 'feature_flags', (t) => t.json('feature_flags').nullable());
  const [roleIdx] = await knex.raw("SHOW INDEX FROM users WHERE Key_name = 'idx_users_role'");
  if (!roleIdx.length) await knex.schema.alterTable('users', (t) => { t.index(['role'], 'idx_users_role'); t.index(['status'], 'idx_users_status'); });

  if (!(await knex.schema.hasTable('audit_logs'))) {
    await knex.schema.createTable('audit_logs', (t) => {
      t.bigIncrements('id').primary();
      t.integer('actor_id').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');
      t.string('actor_role', 20).nullable();
      t.string('action', 80).notNullable();
      t.string('target_type', 40).nullable();
      t.string('target_id', 64).nullable();
      t.json('metadata').nullable();
      t.string('ip', 45).nullable();
      t.string('user_agent', 500).nullable();
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.index(['actor_id', 'created_at'], 'idx_audit_actor_time');
      t.index(['target_type', 'target_id'], 'idx_audit_target');
      t.index(['action', 'created_at'], 'idx_audit_action_time');
    });
  }

  if (!(await knex.schema.hasTable('note_shares'))) {
    await knex.schema.createTable('note_shares', (t) => {
      t.increments('id').primary();
      t.integer('note_id').unsigned().notNullable().references('id').inTable('notes').onDelete('CASCADE');
      t.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.string('token', 64).notNullable().unique();
      t.boolean('active').notNullable().defaultTo(true);
      t.integer('views').notNullable().defaultTo(0);
      t.timestamp('expires_at').nullable();
      t.timestamp('revoked_at').nullable();
      t.integer('revoked_by').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.index(['user_id', 'active'], 'idx_note_shares_user');
      t.index(['note_id'], 'idx_note_shares_note');
    });
  }

  if (!(await knex.schema.hasTable('note_reports'))) {
    await knex.schema.createTable('note_reports', (t) => {
      t.increments('id').primary();
      t.integer('note_share_id').unsigned().notNullable().references('id').inTable('note_shares').onDelete('CASCADE');
      t.string('reporter_ip_hash', 64).nullable();
      t.enu('reason', ['spam', 'abuse', 'copyright', 'privacy', 'misinformation', 'other']).notNullable().defaultTo('other');
      t.text('details').nullable();
      t.enu('status', ['open', 'dismissed', 'actioned']).notNullable().defaultTo('open');
      t.integer('resolved_by').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');
      t.timestamp('resolved_at').nullable();
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.index(['status', 'created_at'], 'idx_reports_status');
      t.index(['note_share_id'], 'idx_reports_share');
    });
  }

  if (!(await knex.schema.hasTable('app_settings'))) {
    await knex.schema.createTable('app_settings', (t) => {
      t.string('key', 80).primary();
      t.json('value').nullable();
      t.integer('updated_by').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');
      t.timestamp('updated_at').notNullable().defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
    });
    const defaults = [
      ['registration_open', true],
      ['ai_global_enabled', true],
      ['default_ai_daily_limit', 50],
      ['maintenance_mode', false],
      ['support_access_disabled', false],
    ];
    for (const [key, value] of defaults) {
      await knex('app_settings').insert({ key, value: JSON.stringify(value) }).onConflict('key').ignore();
    }
  }

  if (!(await knex.schema.hasTable('announcements'))) {
    await knex.schema.createTable('announcements', (t) => {
      t.increments('id').primary();
      t.string('message', 1000).notNullable();
      t.enu('type', ['info', 'warning', 'maintenance']).notNullable().defaultTo('info');
      t.timestamp('starts_at').nullable();
      t.timestamp('ends_at').nullable();
      t.integer('created_by').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');
      t.boolean('active').notNullable().defaultTo(true);
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.index(['active', 'starts_at', 'ends_at'], 'idx_announcements_active');
    });
  }

  if (!(await knex.schema.hasTable('support_access_grants'))) {
    await knex.schema.createTable('support_access_grants', (t) => {
      t.increments('id').primary();
      t.integer('admin_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.integer('target_user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.text('reason').notNullable();
      t.timestamp('granted_at').notNullable().defaultTo(knex.fn.now());
      t.timestamp('expires_at').notNullable();
      t.timestamp('revoked_at').nullable();
      t.timestamp('user_notified_at').nullable();
      t.index(['admin_id', 'expires_at'], 'idx_support_grants_admin');
      t.index(['target_user_id', 'granted_at'], 'idx_support_grants_target');
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('support_access_grants');
  await knex.schema.dropTableIfExists('announcements');
  await knex.schema.dropTableIfExists('app_settings');
  await knex.schema.dropTableIfExists('note_reports');
  await knex.schema.dropTableIfExists('note_shares');
  await knex.schema.dropTableIfExists('audit_logs');
  const cols = ['role', 'status', 'suspended_until', 'suspended_reason', 'last_login_at', 'deleted_at', 'ai_daily_limit', 'storage_limit_mb', 'feature_flags'];
  for (const col of cols) {
    if (await knex.schema.hasColumn('users', col)) {
      if (col === 'role' || col === 'status') {
        const [rows] = await knex.raw(`SHOW INDEX FROM users WHERE Key_name = 'idx_users_${col}'`);
        if (rows.length) await knex.schema.alterTable('users', (t) => t.dropIndex([col], `idx_users_${col}`));
      }
      await knex.schema.alterTable('users', (t) => t.dropColumn(col));
    }
  }
}
