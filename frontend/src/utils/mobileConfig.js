export const MOBILE_APP_ID = 'com.memospace.app';
export const MOBILE_APP_NAME = 'MemoSpace';

const INVALID_URL_MESSAGE = 'Invalid Capacitor URL: expected http:// or https://';

/**
 * Builds the Capacitor config from environment variables. A live URL is
 * optional at the resolver level so unit tests and tooling can inspect the
 * base shape; the mobile CLI scripts refuse to sync without one.
 */
export function resolveMobileConfig(env = process.env) {
  const base = {
    appId: MOBILE_APP_ID,
    appName: MOBILE_APP_NAME,
    webDir: 'dist',
  };

  const raw = String(env.CAPACITOR_SERVER_URL || env.CAPACITOR_APP_URL || '').trim();
  if (!raw) return base;

  if (!/^https?:\/\//i.test(raw)) {
    throw new Error(INVALID_URL_MESSAGE);
  }

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(INVALID_URL_MESSAGE);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(INVALID_URL_MESSAGE);
  }

  const url = raw.replace(/\/$/, '');
  return {
    ...base,
    server: {
      url,
      cleartext: url.startsWith('http://'),
      errorPath: 'offline.html',
    },
  };
}

export default resolveMobileConfig;
