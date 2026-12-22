/**
 * Phase 5.1 — sharing links, collaborator grants and email invitations.
 *
 * Link and invite tokens are stored as SHA-256 hashes only. Optional link
 * passwords are bcrypt hashes. The legacy note_shares table is left untouched
 * for existing public links and moderation reports.
 */
export async function up(knex) {
  if (!(await knex.schema.hasTable('share_links'))) {
    await knex.schema.createTable('share_links', (t) => {
      t.increments('id').primary();
      t.integer('owner_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.string('resource_type', 20).notNullable();
      t.integer('resource_id').unsigned().notNullable();
      t.string('token_hash', 64).notNullable().unique();
      t.string('role', 16).notNullable().defaultTo('viewer');
      t.string('password_hash', 255).nullable();
      t.timestamp('expires_at').nullable();
      t.timestamp('revoked_at').nullable();
      t.integer('revoked_by').unsigned().nullable();
      t.timestamp('last_accessed_at').nullable();
      t.integer('access_count').unsigned().notNullable().defaultTo(0);
      t.timestamps(true, true);
      t.index(['resource_type', 'resource_id'], 'idx_share_links_resource');
      t.index(['owner_id'], 'idx_share_links_owner');
    });
  }

  if (!(await knex.schema.hasTable('resource_shares'))) {
    await knex.schema.createTable('resource_shares', (t) => {
      t.increments('id').primary();
      t.integer('owner_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.string('resource_type', 20).notNullable();
      t.integer('resource_id').unsigned().notNullable();
      t.integer('grantee_user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.string('role', 16).notNullable().defaultTo('viewer');
      t.timestamp('revoked_at').nullable();
      t.timestamps(true, true);
      t.unique(['resource_type', 'resource_id', 'grantee_user_id'], 'uniq_resource_shares_grantee');
      t.index(['grantee_user_id', 'revoked_at'], 'idx_resource_shares_grantee');
    });
  }

  if (!(await knex.schema.hasTable('share_invites'))) {
    await knex.schema.createTable('share_invites', (t) => {
      t.increments('id').primary();
      t.integer('owner_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.string('resource_type', 20).notNullable();
      t.integer('resource_id').unsigned().notNullable();
      t.string('email', 255).notNullable();
      t.string('role', 16).notNullable().defaultTo('viewer');
      t.string('token_hash', 64).notNullable().unique();
      t.timestamp('expires_at').nullable();
      t.timestamp('accepted_at').nullable();
      t.timestamp('revoked_at').nullable();
      t.timestamps(true, true);
      t.index(['resource_type', 'resource_id'], 'idx_share_invites_resource');
      t.index(['email'], 'idx_share_invites_email');
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('share_invites');
  await knex.schema.dropTableIfExists('resource_shares');
  await knex.schema.dropTableIfExists('share_links');
}
