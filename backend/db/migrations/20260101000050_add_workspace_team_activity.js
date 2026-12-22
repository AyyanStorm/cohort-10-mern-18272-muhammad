/**
 * Phase 5.3 — activity history for shared/team workspaces.
 */
export async function up(knex) {
  if (!(await knex.schema.hasTable('workspace_activities'))) {
    await knex.schema.createTable('workspace_activities', (t) => {
      t.increments('id').primary();
      t.integer('workspace_id').unsigned().notNullable().references('id').inTable('workspaces').onDelete('CASCADE');
      t.integer('actor_id').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');
      t.string('action', 80).notNullable();
      t.json('detail').nullable();
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.index(['workspace_id', 'created_at'], 'idx_workspace_activities_workspace');
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('workspace_activities');
}
