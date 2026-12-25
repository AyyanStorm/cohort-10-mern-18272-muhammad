import {
  buildInAppCallbackPath,
  buildNativeRelayUrl,
  NATIVE_OAUTH_REDIRECT,
  oauthRedirectTo,
} from '../utils/nativeOAuth.js';

describe('nativeOAuth helpers', () => {
  test('uses the web callback relay on native and the current origin on web', () => {
    expect(oauthRedirectTo({ isNative: true, origin: 'https://notes.example.com' })).toBe(
      'https://notes.example.com/auth/callback?native=1',
    );
    expect(oauthRedirectTo({ isNative: false, origin: 'https://notes.example.com' })).toBe(
      'https://notes.example.com/auth/callback',
    );
    expect(oauthRedirectTo({ isNative: false, origin: 'https://notes.example.com/' })).toBe(
      'https://notes.example.com/auth/callback',
    );
  });

  test('builds the custom-scheme deep link from the browser relay callback', () => {
    expect(buildNativeRelayUrl('?native=1&code=pkce-code-123&state=abc')).toBe(
      `${NATIVE_OAUTH_REDIRECT}?code=pkce-code-123&state=abc`,
    );
    expect(buildNativeRelayUrl('?native=1&error=access_denied&error_code=otp_expired')).toBe(
      `${NATIVE_OAUTH_REDIRECT}?error=access_denied&error_code=otp_expired`,
    );
    expect(buildNativeRelayUrl('')).toBe(NATIVE_OAUTH_REDIRECT);
  });

  test('preserves authorization codes and error params from the native callback', () => {
    expect(buildInAppCallbackPath('memospace://auth/callback?code=pkce-code-123')).toBe(
      '/auth/callback?code=pkce-code-123',
    );
    expect(
      buildInAppCallbackPath('memospace://auth/callback?error=access_denied&error_code=otp_expired'),
    ).toBe('/auth/callback?error=access_denied&error_code=otp_expired');
    expect(buildInAppCallbackPath('memospace://auth/callback')).toBe('/auth/callback');
  });

  test('rejects wrong schemes, hosts, paths and malformed URLs', () => {
    expect(buildInAppCallbackPath('https://notes.example.com/auth/callback?code=x')).toBeNull();
    expect(buildInAppCallbackPath('otherapp://auth/callback?code=x')).toBeNull();
    expect(buildInAppCallbackPath('memospace://other/callback?code=x')).toBeNull();
    expect(buildInAppCallbackPath('memospace://auth/other?code=x')).toBeNull();
    expect(buildInAppCallbackPath('not a url')).toBeNull();
    expect(buildInAppCallbackPath('')).toBeNull();
    expect(buildInAppCallbackPath(null)).toBeNull();
  });
});
