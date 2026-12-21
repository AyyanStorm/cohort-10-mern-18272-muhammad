import { db } from '../config/db.js';
import { AppError } from '../utils/AppError.js';

export async function storageUsedBytes(userId) {
  const [attachments, versions, inbox] = await Promise.all([
    db('note_attachments').where({ user_id: userId }).sum({ total: 'size_bytes' }).first(),
    db('file_versions').where({ user_id: userId }).sum({ total: 'size_bytes' }).first(),
    db('inbox_items').where({ user_id: userId }).whereNotNull('file_path').sum({ total: 'file_size' }).first(),
  ]);
  return Number(attachments?.total ?? 0) + Number(versions?.total ?? 0) + Number(inbox?.total ?? 0);
}

export async function assertWithinStorageQuota(userId, incomingBytes = 0) {
  const user = await db('users').where({ id: userId }).first('storage_limit_mb');
  if (!user || user.storage_limit_mb === null || user.storage_limit_mb === undefined) return;
  const limitBytes = Number(user.storage_limit_mb) * 1024 * 1024;
  const used = await storageUsedBytes(userId);
  if (used + Number(incomingBytes || 0) > limitBytes) {
    throw new AppError('Storage limit reached for this account. Remove files or ask an administrator to raise the limit.', 413, 'STORAGE_QUOTA_EXCEEDED');
  }
}

export default { storageUsedBytes, assertWithinStorageQuota };
