import {
  buildInAppCallbackPath,
  NATIVE_OAUTH_REDIRECT,
  oauthRedirectTo,
} from '../utils/nativeOAuth.js';

describe('nativeOAuth helpers', () => {
  test('uses the custom scheme only on native and the current origin on web', () => {
    expect(oauthRedirectTo({ isNative: true, origin: 'https://notes.example.com' })).toBe(
      NATIVE_OAUTH_REDIRECT,
    );
    expect(oauthRedirectTo({ isNative: false, origin: 'https://notes.example.com' })).toBe(
      'https://notes.example.com/auth/callback',
    );
    expect(oauthRedirectTo({ isNative: false, origin: 'https://notes.example.com/' })).toBe(
      'https://notes.example.com/auth/callback',
    );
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
