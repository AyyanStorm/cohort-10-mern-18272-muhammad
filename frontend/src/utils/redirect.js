export function safeRedirectPath(value, fallback = '/') {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return fallback;
  if (trimmed.includes('\\') || /[\r\n]/.test(trimmed)) return fallback;
  if (trimmed === '/login' || trimmed === '/signup' || trimmed.startsWith('/auth/callback')) {
    return fallback;
  }
  return trimmed;
}

export function hardRedirect(target) {
  window.location.replace(target);
}

export default safeRedirectPath;
