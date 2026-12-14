import os from 'node:os';
import path from 'node:path';

// Loaded by .mocharc.json before any test file, so it runs before env.js reads
// process.env. The test suite truncates tables; pointing it at a database whose
// name does not end in `_test` would wipe real data (that is exactly what happened
// once when mocha was invoked directly instead of through `npm test`).
const TEST_DATABASE = process.env.DB_NAME_TEST || 'notes_app_test';

if (!process.env.NODE_ENV) {
  process.env.NODE_ENV = 'test';
}

if (!process.env.DB_NAME || !process.env.DB_NAME.endsWith('_test')) {
  // eslint-disable-next-line no-console
  console.warn(
    `[tests] DB_NAME="${process.env.DB_NAME ?? '(unset)'}" is not a *_test database; ` +
      `using "${TEST_DATABASE}" instead.`,
  );
  process.env.DB_NAME = TEST_DATABASE;
}

if (!process.env.LOG_LEVEL) {
  process.env.LOG_LEVEL = 'silent';
}

// Tests must never call a provider or queue AI jobs: the LLM client is stubbed
// in unit tests, and any stray AI_ENABLED in the operator's shell would make the
// note-creation path enqueue jobs and flip ai_status to pending mid-test.
process.env.AI_ENABLED = 'false';
process.env.AI_PROVIDER_API_KEY = '';

// Test uploads go to a throwaway folder so they never mix with local dev files.
process.env.UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(os.tmpdir(), `notes-app-test-uploads-${process.pid}`);
