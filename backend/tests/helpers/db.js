import { db } from '../../src/config/db.js';
import env from '../../src/config/env.js';
import { adminRateLimiter, writeLimiter } from '../../src/middlewares/rateLimit.js';
import { clearUserAuthCache } from '../../src/middlewares/authCache.js';
import collabService from '../../src/services/collabService.js';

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
  // Cancel any pending collaboration debounce saves before deleting their rows.
  collabService.resetRooms();
  const tables = [
    'integration_oauth_states',
    'integration_connections',
    'automation_runs',
    'automation_rules',
    'inbound_tokens',
    'webhook_deliveries',
    'webhook_subscriptions',
    'api_keys',
    'workspace_activities',
    'ai_messages',
      'note_comment_mentions',
      'note_comments',
      'collab_snapshots',
      'collab_documents',
    'ai_conversations',
    'study_items',
    'ai_embeddings',
    'ai_cache',
    'ai_usage',
    'import_jobs',
    'clips',
    'capture_tokens',
    'transcripts',
    'support_access_grants',
    'note_reports',
    'note_shares',
    'audit_logs',
    'announcements',
    'file_annotations',
    'attachment_texts',
    'file_versions',
    'database_views',
    'custom_database_views',
    'database_rows',
    'database_properties',
    'databases',
    'journal_entries',
    'habit_logs',
    'habits',
    'focus_sessions',
    'canvases',
    'project_views',
    'project_activity',
    'project_columns',
    'projects',
    'note_properties',
    'note_links',
    'knowledge_collections',
    'jobs',
    'notification_deliveries',
    'inbox_items',
    'daily_goals',
    'notifications',
    'reminders',
    'notification_preferences',
    'events',
    'note_views',
    'note_versions',
    'note_templates',
    'task_checklist_items',
    'task_tag_links',
    'task_tags',
    'task_categories',
    'tasks',
    'note_attachments',
    'note_tags',
    'notes',
    'saved_searches',
    'search_history',
    'tags',
    'folders',
    'user_sessions',
    'user_backup_codes',
    'revoked_tokens',
    'password_reset_tokens',
    'share_invites',
    'resource_shares',
    'share_links',
    'workspace_members',
    'workspaces',
    'email_verification_tokens',
    'users',
  ];
  // DELETE instead of TRUNCATE: TRUNCATE is DDL and makes InnoDB drop and
  // rebuild each table (including full-text indexes) on disk. Running that for
  // ~75 tables before every integration test took ~1.5–2 s per test and made
  // the suite take several minutes. A single information_schema lookup plus
  // DELETE keeps the same clean-row guarantee for a fraction of the cost.
  const [rows] = await db.raw(
    'SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()',
  );
  const existing = new Set(rows.map((row) => row.TABLE_NAME || row.table_name));
  await db.raw('SET FOREIGN_KEY_CHECKS = 0');
  try {
    for (const table of tables) {
      if (existing.has(table)) {
        await db.raw('DELETE FROM ??', [table]);
      }
    }
  } finally {
    await db.raw('SET FOREIGN_KEY_CHECKS = 1');
  }

  // In-process stores and the auth cache survive a row delete; clear them so
  // limiter budgets and cached account state never bleed between tests.
  writeLimiter.resetStore?.();
  adminRateLimiter.resetStore?.();
  clearUserAuthCache();
}

export default db;
