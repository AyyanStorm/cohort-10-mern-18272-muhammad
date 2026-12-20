export async function up(knex) {
  if (!(await knex.schema.hasTable('file_versions'))) {
    await knex.schema.createTable('file_versions', (table) => {
      table.increments('id').primary();
      table.integer('attachment_id').unsigned().notNullable().references('id').inTable('note_attachments').onDelete('CASCADE');
      table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.integer('workspace_id').unsigned().nullable().references('id').inTable('workspaces').onDelete('CASCADE');
      table.string('file_path', 255).notNullable();
      table.string('original_name', 255).nullable();
      table.string('mime_type', 64).notNullable();
      table.integer('size_bytes').unsigned().notNullable();
      table.integer('version_number').unsigned().notNullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.index(['attachment_id', 'version_number'], 'idx_file_versions_attachment');
      table.index(['user_id'], 'idx_file_versions_user');
    });
  }
  if (!(await knex.schema.hasTable('file_annotations'))) {
    await knex.schema.createTable('file_annotations', (table) => {
      table.increments('id').primary();
      table.integer('attachment_id').unsigned().notNullable().references('id').inTable('note_attachments').onDelete('CASCADE');
      table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.integer('workspace_id').unsigned().nullable().references('id').inTable('workspaces').onDelete('CASCADE');
      table.integer('page').unsigned().notNullable().defaultTo(1);
      table.string('type', 20).notNullable().defaultTo('comment');
      table.text('data_json').nullable();
      table.string('color', 20).nullable();
      table.text('comment').nullable();
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.timestamp('updated_at').notNullable().defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
      table.index(['attachment_id', 'page'], 'idx_file_annotations_attachment');
      table.index(['user_id'], 'idx_file_annotations_user');
    });
  }
  if (!(await knex.schema.hasTable('attachment_texts'))) {
    await knex.schema.createTable('attachment_texts', (table) => {
      table.increments('id').primary();
      table.integer('attachment_id').unsigned().notNullable().unique().references('id').inTable('note_attachments').onDelete('CASCADE');
      table.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.integer('workspace_id').unsigned().nullable().references('id').inTable('workspaces').onDelete('CASCADE');
      table.longtext('content').notNullable();
      table.string('source', 20).notNullable().defaultTo('pdf');
      table.integer('page_count').unsigned().nullable();
      table.integer('char_count').unsigned().notNullable().defaultTo(0);
      table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      table.timestamp('updated_at').notNullable().defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
      table.index(['user_id'], 'idx_attachment_texts_user');
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('attachment_texts');
  await knex.schema.dropTableIfExists('file_annotations');
  await knex.schema.dropTableIfExists('file_versions');
}
