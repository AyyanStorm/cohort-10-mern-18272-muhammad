import userRepository from '../repositories/userRepository.js';

const MAX_TTL_MS = 30_000;
const cache = new Map();

function now() {
  return Date.now();
}

export function invalidateUserAuthCache(userId) {
  if (userId === null || userId === undefined) cache.clear();
  else cache.delete(Number(userId));
}

export function clearUserAuthCache() {
  cache.clear();
}

export async function getAuthAccount(userId, { ttlMs = MAX_TTL_MS } = {}) {
  const id = Number(userId);
  const hit = cache.get(id);
  if (hit && now() - hit.loadedAt < Math.min(ttlMs, MAX_TTL_MS)) return hit.account;
  const account = await userRepository.findAuthById(id);
  if (account) cache.set(id, { account, loadedAt: now() });
  else cache.delete(id);
  return account;
}

export const authCacheTtlMs = MAX_TTL_MS;
export default { invalidateUserAuthCache, clearUserAuthCache, getAuthAccount };
