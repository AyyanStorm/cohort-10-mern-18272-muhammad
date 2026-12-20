export async function up(knex) {
  if (!(await knex.schema.hasColumn('notes', 'note_type'))) {
    await knex.schema.alterTable('notes', (table) => {
      table.string('note_type', 20).notNullable().defaultTo('note');
      table.date('note_date').nullable();
      table.index(['user_id', 'note_type'], 'idx_notes_type');
    });
  }
  if (!(await knex.schema.hasTable('note_links'))) {
    await knex.schema.createTable('note_links', (table) => {
      table.increments('id').primary();
      table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.integer('workspace_id').unsigned().nullable().references('id').inTable('workspaces').onDelete('CASCADE');
      table.integer('source_note_id').unsigned().notNullable().references('id').inTable('notes').onDelete('CASCADE');
      table.integer('target_note_id').unsigned().nullable().references('id').inTable('notes').onDelete('CASCADE');
      table.string('target_type', 20).notNullable().defaultTo('note');
      table.integer('target_id').unsigned().nullable();
      table.string('context', 255).nullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.index(['source_note_id'], 'idx_note_links_source');
      table.index(['target_note_id'], 'idx_note_links_target');
      table.index(['workspace_id'], 'idx_note_links_workspace');
    });
  }
  if (!(await knex.schema.hasTable('note_properties'))) {
    await knex.schema.createTable('note_properties', (table) => {
      table.increments('id').primary();
      table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.integer('workspace_id').unsigned().nullable().references('id').inTable('workspaces').onDelete('CASCADE');
      table.integer('note_id').unsigned().notNullable().references('id').inTable('notes').onDelete('CASCADE');
      table.string('property_key', 80).notNullable();
      table.text('property_value').nullable();
      table.string('property_type', 20).notNullable().defaultTo('text');
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.timestamp('updated_at').notNullable().defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
      table.unique(['note_id', 'property_key'], 'uniq_note_property');
      table.index(['workspace_id'], 'idx_note_properties_workspace');
    });
  }
  if (!(await knex.schema.hasTable('knowledge_collections'))) {
    await knex.schema.createTable('knowledge_collections', (table) => {
      table.increments('id').primary();
      table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.integer('workspace_id').unsigned().nullable().references('id').inTable('workspaces').onDelete('CASCADE');
      table.string('name', 100).notNullable();
      table.string('description', 255).nullable();
      table.text('filter_json').nullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.timestamp('updated_at').notNullable().defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
      table.index(['workspace_id'], 'idx_knowledge_collections_workspace');
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('knowledge_collections');
  await knex.schema.dropTableIfExists('note_properties');
  await knex.schema.dropTableIfExists('note_links');
  if (await knex.schema.hasColumn('notes', 'note_type')) {
    await knex.schema.alterTable('notes', (table) => {
      table.dropIndex(['user_id', 'note_type'], 'idx_notes_type');
      table.dropColumn('note_type');
      table.dropColumn('note_date');
    });
  }
}
