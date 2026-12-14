import { db } from '../config/db.js';
import { logger } from '../config/logger.js';

export const PURGE_BATCH_SIZE = 1000;
export const PURGE_LOCK_NAME = 'purge_tokens';
export const PURGE_INTERVAL_MS = 60 * 60 * 1000;

// Rows that can no longer be needed: revoked JWTs past their expiry, and reset
// tokens that are either expired or already used.
export const PURGE_TARGETS = [
  { table: 'revoked_tokens', where: 'expires_at < NOW()', label: 'revokedTokensDeleted' },
  {
    table: 'password_reset_tokens',
    where: '(expires_at < NOW() OR used_at IS NOT NULL)',
    label: 'resetTokensDeleted',
  },
];

async function deleteInBatches(trx, { table, where }, batchSize) {
  let deleted = 0;

  for (;;) {
    // One batch at a time on purpose: a large backlog must not hold the table
    // for the whole delete, and the loop ends when a batch affects zero rows.
    const [result] = await trx.raw(`DELETE FROM ${table} WHERE ${where} ORDER BY id LIMIT ?`, [
      batchSize,
    ]);
    const affected = Number(result?.affectedRows ?? 0);
    deleted += affected;

    if (affected === 0) return deleted;
  }
}

/**
 * Delete expired revoked_tokens and expired/used password_reset_tokens in
 * batches. GET_LOCK is a MySQL session lock, so the whole purge runs inside one
 * transaction (one pooled connection) and a second instance that cannot take
 * the lock simply skips this hour.
 */
export async function purgeExpiredTokens({
  batchSize = PURGE_BATCH_SIZE,
  transaction = (callback) => db.transaction(callback),
} = {}) {
  const result = await transaction(async (trx) => {
    const [lockRows] = await trx.raw('SELECT GET_LOCK(?, 0) AS acquired', [PURGE_LOCK_NAME]);
    const acquired = Number(lockRows?.[0]?.acquired) === 1;

    if (!acquired) {
      return { skipped: true, revokedTokensDeleted: 0, resetTokensDeleted: 0 };
    }

    try {
      const counts = {};
      for (const target of PURGE_TARGETS) {
        counts[target.label] = await deleteInBatches(trx, target, batchSize);
      }
      return { skipped: false, ...counts };
    } finally {
      await trx
        .raw('SELECT RELEASE_LOCK(?)', [PURGE_LOCK_NAME])
        .catch((error) => logger.warn({ err: error }, 'purge token lock release failed'));
    }
  });

  if (result.skipped) {
    logger.debug('purge skipped: another instance holds the purge_tokens lock');
    return result;
  }

  logger.info(result, 'purged expired tokens');
  return result;
}

export default purgeExpiredTokens;
