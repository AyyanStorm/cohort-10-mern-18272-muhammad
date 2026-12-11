import { db } from '../../src/config/db.js';

export async function migrateLatest() {
  await db.migrate.latest({ directory: './db/migrations' });
}

export async function truncateAll() {
  const tables = ['revoked_tokens', 'notes', 'users'];
  await db.raw('SET FOREIGN_KEY_CHECKS = 0');
  for (const table of tables) {
    if (await db.schema.hasTable(table)) {
      await db.raw('TRUNCATE TABLE ??', [table]);
    }
  }
  await db.raw('SET FOREIGN_KEY_CHECKS = 1');
}

export default db;
