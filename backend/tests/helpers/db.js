import { db } from '../../src/config/db.js';
import env from '../../src/config/env.js';

// Belt and braces: even if a run bypasses .mocharc's setup file, nothing in the
// test helpers may touch a database that is not clearly a throwaway test schema.
function assertTestDatabase() {
  if (!env.db.name.endsWith('_test')) {
    throw new Error(
      `Refusing to run destructive test helpers against "${env.db.name}". ` +
        'Set DB_NAME=notes_app_test (npm test does this) or run through .mocharc.',
    );
  }
}

export async function migrateLatest() {
  assertTestDatabase();
  await db.migrate.latest({ directory: './db/migrations' });
}

export async function truncateAll() {
  assertTestDatabase();
  const tables = [
    'jobs',
    'note_tags',
    'notes',
    'tags',
    'folders',
    'revoked_tokens',
    'password_reset_tokens',
    'users',
  ];
  await db.raw('SET FOREIGN_KEY_CHECKS = 0');
  for (const table of tables) {
    if (await db.schema.hasTable(table)) {
      await db.raw('TRUNCATE TABLE ??', [table]);
    }
  }
  await db.raw('SET FOREIGN_KEY_CHECKS = 1');
}

export default db;
