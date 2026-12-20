export async function up(knex) {
  if (!(await knex.schema.hasTable('capture_tokens'))) {
    await knex.schema.createTable('capture_tokens', (table) => {
      table.increments('id').primary();
      table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.integer('workspace_id').unsigned().nullable().references('id').inTable('workspaces').onDelete('CASCADE');
      table.string('name', 80).notNullable();
      table.string('token_hash', 64).notNullable().unique();
      table.string('token_prefix', 16).notNullable();
      table.string('scopes', 120).notNullable().defaultTo('capture');
      table.timestamp('last_used_at').nullable();
      table.timestamp('revoked_at').nullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.index(['user_id', 'revoked_at'], 'idx_capture_tokens_user');
    });
  }
  if (!(await knex.schema.hasTable('clips'))) {
    await knex.schema.createTable('clips', (table) => {
      table.increments('id').primary();
      table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.integer('workspace_id').unsigned().nullable().references('id').inTable('workspaces').onDelete('CASCADE');
      table.integer('note_id').unsigned().nullable().references('id').inTable('notes').onDelete('SET NULL');
      table.integer('inbox_item_id').unsigned().nullable().references('id').inTable('inbox_items').onDelete('SET NULL');
      table.string('type', 20).notNullable().defaultTo('page');
      table.string('title', 255).notNullable().defaultTo('');
      table.text('url').nullable();
      table.text('excerpt').nullable();
      table.longtext('content_html').nullable();
      table.longtext('metadata_json').nullable();
      table.longtext('highlights_json').nullable();
      table.boolean('bookmarked').notNullable().defaultTo(false);
      table.string('source', 30).notNullable().defaultTo('extension');
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.timestamp('updated_at').notNullable().defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
      table.index(['user_id', 'created_at'], 'idx_clips_user_created');
      table.index(['user_id', 'bookmarked'], 'idx_clips_user_bookmark');
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('clips');
  await knex.schema.dropTableIfExists('capture_tokens');
}
