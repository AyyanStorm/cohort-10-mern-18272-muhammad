/**
 * Decide whether a session token has consumed at least half of its lifetime and
 * should be refreshed on an authenticated request.
 */
export function shouldRenewSession({ iat, exp } = {}, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!Number.isFinite(iat) || !Number.isFinite(exp)) return false;
  const lifetime = exp - iat;
  if (lifetime <= 0) return false;
  return exp - nowSeconds < lifetime / 2;
}

export default { shouldRenewSession };
