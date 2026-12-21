/**
 * P4.1 AI platform: usage/cost ledger, response cache, local embedding index,
 * saved study items and persisted AI conversations (notes Q&A + document chat).
 * No external provider is required; the app has a deterministic local fallback.
 */
export async function up(knex) {
  if (!(await knex.schema.hasTable('ai_usage'))) {
    await knex.schema.createTable('ai_usage', (table) => {
      table.increments('id').primary();
      table
        .integer('user_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE');
      table.integer('workspace_id').unsigned().nullable();
      table.string('feature', 40).notNullable();
      table.string('provider', 30).notNullable();
      table.string('model', 100).notNullable();
      table.integer('prompt_tokens').unsigned().notNullable().defaultTo(0);
      table.integer('completion_tokens').unsigned().notNullable().defaultTo(0);
      table.integer('total_tokens').unsigned().notNullable().defaultTo(0);
      table.decimal('cost_usd', 10, 6).notNullable().defaultTo(0);
      table.boolean('cached').notNullable().defaultTo(false);
      table.string('status', 20).notNullable().defaultTo('ok');
      table.integer('latency_ms').unsigned().notNullable().defaultTo(0);
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.index(['user_id', 'created_at'], 'idx_ai_usage_user_created');
      table.index(['feature', 'created_at'], 'idx_ai_usage_feature_created');
      table.index(['status'], 'idx_ai_usage_status');
    });
  }

  if (!(await knex.schema.hasTable('ai_cache'))) {
    await knex.schema.createTable('ai_cache', (table) => {
      table.increments('id').primary();
      table
        .integer('user_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE');
      table.string('feature', 40).notNullable();
      table.string('cache_key', 64).notNullable();
      table.longtext('response').notNullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.timestamp('expires_at').notNullable();
      table.unique(['user_id', 'feature', 'cache_key'], 'uq_ai_cache_user_feature_key');
      table.index(['expires_at'], 'idx_ai_cache_expires');
    });
  }

  if (!(await knex.schema.hasTable('ai_embeddings'))) {
    await knex.schema.createTable('ai_embeddings', (table) => {
      table.increments('id').primary();
      table
        .integer('user_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE');
      table.integer('workspace_id').unsigned().nullable();
      table.string('source_type', 20).notNullable();
      table.integer('source_id').unsigned().notNullable();
      table.integer('chunk_index').unsigned().notNullable().defaultTo(0);
      table.text('content').notNullable();
      table.longtext('embedding').notNullable();
      table.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
      table.unique(['source_type', 'source_id', 'chunk_index'], 'uq_ai_embeddings_source_chunk');
      table.index(['user_id', 'source_type'], 'idx_ai_embeddings_user_source');
    });
  }

  if (!(await knex.schema.hasTable('study_items'))) {
    await knex.schema.createTable('study_items', (table) => {
      table.increments('id').primary();
      table
        .integer('user_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE');
      table.integer('workspace_id').unsigned().nullable();
      table
        .integer('note_id')
        .unsigned()
        .nullable()
        .references('id')
        .inTable('notes')
        .onDelete('SET NULL');
      table.string('title', 160).notNullable();
      table.string('kind', 20).notNullable().defaultTo('study_guide');
      table.longtext('data_json').notNullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
      table.index(['user_id', 'created_at'], 'idx_study_items_user_created');
      table.index(['note_id'], 'idx_study_items_note');
    });
  }

  if (!(await knex.schema.hasTable('ai_conversations'))) {
    await knex.schema.createTable('ai_conversations', (table) => {
      table.increments('id').primary();
      table
        .integer('user_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE');
      table.integer('workspace_id').unsigned().nullable();
      table.string('kind', 20).notNullable().defaultTo('notes');
      table.integer('note_id').unsigned().nullable();
      table.integer('attachment_id').unsigned().nullable();
      table.string('title', 160).notNullable().defaultTo('AI chat');
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
      table.index(['user_id', 'kind', 'updated_at'], 'idx_ai_conversations_user_kind');
    });
  }

  if (!(await knex.schema.hasTable('ai_messages'))) {
    await knex.schema.createTable('ai_messages', (table) => {
      table.increments('id').primary();
      table
        .integer('conversation_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('ai_conversations')
        .onDelete('CASCADE');
      table
        .integer('user_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE');
      table.string('role', 20).notNullable();
      table.mediumtext('content').notNullable();
      table.longtext('citations_json').nullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.index(['conversation_id', 'created_at'], 'idx_ai_messages_conversation');
      table.index(['user_id'], 'idx_ai_messages_user');
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('ai_messages');
  await knex.schema.dropTableIfExists('ai_conversations');
  await knex.schema.dropTableIfExists('study_items');
  await knex.schema.dropTableIfExists('ai_embeddings');
  await knex.schema.dropTableIfExists('ai_cache');
  await knex.schema.dropTableIfExists('ai_usage');
}
