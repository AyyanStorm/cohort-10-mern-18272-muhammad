/**
 * Phase 6.1 — generic custom-database engine.
 * A database owns typed properties and rows; values live in validated JSON so
 * every property type shares one schema.
 */
export async function up(knex) {
  if (!(await knex.schema.hasTable('databases'))) {
    await knex.schema.createTable('databases', (t) => {
      t.increments('id').primary();
      t.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.integer('workspace_id').unsigned().nullable().references('id').inTable('workspaces').onDelete('CASCADE');
      t.string('name', 120).notNullable();
      t.text('description').nullable();
      t.string('icon', 40).nullable();
      t.string('template', 40).nullable();
      t.string('default_view', 20).notNullable().defaultTo('table');
      t.json('view_config').nullable();
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
      t.index(['user_id', 'workspace_id'], 'idx_databases_user_workspace');
    });
  }

  if (!(await knex.schema.hasTable('database_properties'))) {
    await knex.schema.createTable('database_properties', (t) => {
      t.increments('id').primary();
      t.integer('database_id').unsigned().notNullable().references('id').inTable('databases').onDelete('CASCADE');
      t.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.integer('workspace_id').unsigned().nullable().references('id').inTable('workspaces').onDelete('CASCADE');
      t.string('name', 120).notNullable();
      t.string('type', 20).notNullable();
      t.json('config').nullable();
      t.integer('position').unsigned().notNullable().defaultTo(0);
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
      t.unique(['database_id', 'name'], 'uniq_database_property_name');
      t.index(['database_id', 'position'], 'idx_database_properties_order');
    });
  }

  if (!(await knex.schema.hasTable('database_rows'))) {
    await knex.schema.createTable('database_rows', (t) => {
      t.increments('id').primary();
      t.integer('database_id').unsigned().notNullable().references('id').inTable('databases').onDelete('CASCADE');
      t.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.integer('workspace_id').unsigned().nullable().references('id').inTable('workspaces').onDelete('CASCADE');
      t.json('values_json').nullable();
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
      t.index(['database_id', 'updated_at'], 'idx_database_rows_updated');
      t.index(['user_id', 'workspace_id'], 'idx_database_rows_user_workspace');
    });
  }

  if (!(await knex.schema.hasTable('custom_database_views'))) {
    await knex.schema.createTable('custom_database_views', (t) => {
      t.increments('id').primary();
      t.integer('database_id').unsigned().notNullable().references('id').inTable('databases').onDelete('CASCADE');
      t.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.integer('workspace_id').unsigned().nullable().references('id').inTable('workspaces').onDelete('CASCADE');
      t.string('name', 120).notNullable();
      t.string('type', 20).notNullable().defaultTo('table');
      t.json('config').nullable();
      t.integer('position').unsigned().notNullable().defaultTo(0);
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
      t.index(['database_id', 'position'], 'idx_custom_database_views_order');
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('custom_database_views');
  await knex.schema.dropTableIfExists('database_rows');
  await knex.schema.dropTableIfExists('database_properties');
  await knex.schema.dropTableIfExists('databases');
}
