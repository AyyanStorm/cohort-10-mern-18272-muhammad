import { db } from '../../src/config/db.js';
import env from '../../src/config/env.js';
import { adminRateLimiter, writeLimiter } from '../../src/middlewares/rateLimit.js';
import { clearUserAuthCache } from '../../src/middlewares/authCache.js';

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
  await db.raw('SET FOREIGN_KEY_CHECKS = 0');
  for (const table of tables) {
    if (await db.schema.hasTable(table)) {
      await db.raw('TRUNCATE TABLE ??', [table]);
    }
  }
  await db.raw('SET FOREIGN_KEY_CHECKS = 1');

  // TRUNCATE resets AUTO_INCREMENT, so every suite starts writing as user 1/2
  // again. The write limiter is in-process and keyed by user id, so without this
  // its budget would carry over between suites and eventually return 429.
  writeLimiter.resetStore?.();
  adminRateLimiter.resetStore?.();
  clearUserAuthCache();
}

export default db;
