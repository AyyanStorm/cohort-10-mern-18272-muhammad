/**
 * P2.1: Workspaces and workspace memberships. Existing users and their content
 * are backfilled into one default personal workspace so no data is orphaned.
 */

const SCOPED_TABLES = [
  'notes',
  'folders',
  'tags',
  'tasks',
  'task_categories',
  'task_tags',
  'events',
  'reminders',
  'note_templates',
  'saved_searches',
  'search_history',
  'inbox_items',
  'daily_goals',
];

async function addWorkspaceColumn(knex, tableName) {
  if (await knex.schema.hasColumn(tableName, 'workspace_id')) return;
  await knex.schema.alterTable(tableName, (table) => {
    table.integer('workspace_id').unsigned().nullable();
    table.index('workspace_id', `idx_ws_${tableName}_workspace_id`);
  });
  await knex.schema.alterTable(tableName, (table) => {
    table
      .foreign('workspace_id', `fk_ws_${tableName}_workspace`)
      .references('id')
      .inTable('workspaces')
      .onDelete('CASCADE');
  });
}

const UNIQUE_INDEXES = {
  folders: ['folders_user_id_name_unique', 'uq_ws_folders_user_workspace_name'],
  tags: ['tags_user_id_name_unique', 'uq_ws_tags_user_workspace_name'],
  saved_searches: ['uq_saved_searches_user_name', 'uq_ws_saved_searches_user_workspace_name'],
  task_categories: ['uq_task_categories_user_name', 'uq_ws_task_categories_user_workspace_name'],
  task_tags: ['uq_task_tags_user_name', 'uq_ws_task_tags_user_workspace_name'],
};

export async function up(knex) {
  if (!(await knex.schema.hasTable('workspaces'))) {
    await knex.schema.createTable('workspaces', (table) => {
      table.increments('id').primary();
      table
        .integer('user_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE');
      table.string('name', 80).notNullable();
      table.string('type', 20).notNullable().defaultTo('personal');
      table.boolean('is_default').notNullable().defaultTo(false);
      table.timestamps(true, true);
      table.index(['user_id', 'is_default'], 'idx_workspaces_user_default');
    });
  }

  if (!(await knex.schema.hasTable('workspace_members'))) {
    await knex.schema.createTable('workspace_members', (table) => {
      table.increments('id').primary();
      table
        .integer('workspace_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('workspaces')
        .onDelete('CASCADE');
      table
        .integer('user_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('users')
        .onDelete('CASCADE');
      table.string('role', 20).notNullable().defaultTo('owner');
      table.timestamps(true, true);
      table.unique(['workspace_id', 'user_id'], 'uniq_workspace_members_workspace_user');
      table.index('user_id', 'idx_workspace_members_user');
    });
  }

  for (const tableName of SCOPED_TABLES) {
    if (await knex.schema.hasTable(tableName)) {
      await addWorkspaceColumn(knex, tableName);
    }
  }

  // Names only need to be unique inside a workspace, not across the whole user.
  // Add the replacement first: on `tags` the old unique index is the only one
  // supporting the user_id foreign key, so dropping it before another
  // user_id-leading index exists fails (and leaves the old per-user rule in force).
  for (const [tableName, [oldIndex, newIndex]] of Object.entries(UNIQUE_INDEXES)) {
    if (!(await knex.schema.hasTable(tableName))) continue;
    try {
      await knex.raw(
        'ALTER TABLE ?? ADD UNIQUE KEY ?? (user_id, workspace_id, name)',
        [tableName, newIndex],
      );
    } catch {
      // New unique index already exists.
    }
    try {
      await knex.raw('ALTER TABLE ?? DROP INDEX ??', [tableName, oldIndex]);
    } catch {
      // Index may not exist or already changed.
    }
  }

  const users = await knex('users').select('id').orderBy('id', 'asc');
  for (const user of users) {
    let workspace = await knex('workspaces')
      .where({ user_id: user.id, is_default: true })
      .first();
    if (!workspace) {
      const [workspaceId] = await knex('workspaces').insert({
        user_id: user.id,
        name: 'Personal',
        type: 'personal',
        is_default: true,
      });
      workspace = { id: workspaceId };
      await knex('workspace_members')
        .insert({ workspace_id: workspaceId, user_id: user.id, role: 'owner' })
        .onConflict(['workspace_id', 'user_id'])
        .ignore();
    }

    for (const tableName of SCOPED_TABLES) {
      if (!(await knex.schema.hasTable(tableName))) continue;
      if (!(await knex.schema.hasColumn(tableName, 'workspace_id'))) continue;
      await knex(tableName)
        .where({ user_id: user.id })
        .whereNull('workspace_id')
        .update({ workspace_id: workspace.id });
    }
  }
}

export async function down(knex) {
  for (const [tableName, [oldIndex, newIndex]] of Object.entries(UNIQUE_INDEXES)) {
    if (!(await knex.schema.hasTable(tableName))) continue;
    try {
      await knex.raw('ALTER TABLE ?? ADD UNIQUE KEY ?? (user_id, name)', [tableName, oldIndex]);
    } catch {
      // Pre-existing index could not be recreated (e.g. duplicate names).
    }
    try {
      await knex.raw('ALTER TABLE ?? DROP INDEX ??', [tableName, newIndex]);
    } catch {
      // Index may already be gone.
    }
  }
  for (const tableName of SCOPED_TABLES) {
    if (!(await knex.schema.hasTable(tableName))) continue;
    if (!(await knex.schema.hasColumn(tableName, 'workspace_id'))) continue;
    try {
      await knex.schema.alterTable(tableName, (table) => {
        table.dropForeign('workspace_id', `fk_ws_${tableName}_workspace`);
      });
    } catch {
      // Some MySQL versions drop the backing index with the foreign key.
    }
    try {
      await knex.schema.alterTable(tableName, (table) => {
        table.dropIndex('workspace_id', `idx_ws_${tableName}_workspace_id`);
      });
    } catch {
      // Index may already be gone.
    }
    await knex.schema.alterTable(tableName, (table) => {
      table.dropColumn('workspace_id');
    });
  }
  await knex.schema.dropTableIfExists('workspace_members');
  await knex.schema.dropTableIfExists('workspaces');
}
