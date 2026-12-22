/**
 * Phase 5.2 — Yjs collaborative documents, snapshots and threaded comments.
 */
export async function up(knex) {
  if (!(await knex.schema.hasTable('collab_documents'))) {
    await knex.schema.createTable('collab_documents', (t) => {
      t.increments('id').primary();
      t.integer('note_id').unsigned().notNullable().unique().references('id').inTable('notes').onDelete('CASCADE');
      t.longtext('y_state').nullable();
      t.timestamps(true, true);
    });
  }

  if (!(await knex.schema.hasTable('collab_snapshots'))) {
    await knex.schema.createTable('collab_snapshots', (t) => {
      t.increments('id').primary();
      t.integer('note_id').unsigned().notNullable().references('id').inTable('notes').onDelete('CASCADE');
      t.integer('created_by').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.string('label', 120).nullable();
      t.string('title', 255).nullable();
      t.longtext('content').nullable();
      t.longtext('y_state').nullable();
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.index(['note_id', 'created_at'], 'idx_collab_snapshots_note');
    });
  }

  if (!(await knex.schema.hasTable('note_comments'))) {
    await knex.schema.createTable('note_comments', (t) => {
      t.increments('id').primary();
      t.integer('note_id').unsigned().notNullable().references('id').inTable('notes').onDelete('CASCADE');
      t.integer('user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.integer('parent_id').unsigned().nullable().references('id').inTable('note_comments').onDelete('CASCADE');
      t.text('body').notNullable();
      t.timestamp('deleted_at').nullable();
      t.timestamps(true, true);
      t.index(['note_id', 'created_at'], 'idx_note_comments_note');
      t.index(['parent_id'], 'idx_note_comments_parent');
    });
  }

  if (!(await knex.schema.hasTable('note_comment_mentions'))) {
    await knex.schema.createTable('note_comment_mentions', (t) => {
      t.increments('id').primary();
      t.integer('comment_id').unsigned().notNullable().references('id').inTable('note_comments').onDelete('CASCADE');
      t.integer('mentioned_user_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.timestamp('notified_at').nullable();
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.unique(['comment_id', 'mentioned_user_id'], 'uniq_comment_mention');
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('note_comment_mentions');
  await knex.schema.dropTableIfExists('note_comments');
  await knex.schema.dropTableIfExists('collab_snapshots');
  await knex.schema.dropTableIfExists('collab_documents');
}
