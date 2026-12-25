import { MOBILE_APP_ID, MOBILE_APP_NAME, resolveMobileConfig } from '../utils/mobileConfig.js';

test('returns base config without a server block when no URL is set', () => {
  expect(resolveMobileConfig({})).toMatchObject({
    appId: MOBILE_APP_ID,
    appName: MOBILE_APP_NAME,
    webDir: 'dist',
  });
  expect(resolveMobileConfig({}).server).toBeUndefined();
});

test('uses CAPACITOR_SERVER_URL before CAPACITOR_APP_URL and strips one trailing slash', () => {
  const config = resolveMobileConfig({
    CAPACITOR_SERVER_URL: 'http://10.0.2.2:5173/',
    CAPACITOR_APP_URL: 'http://192.0.2.10:8200',
  });
  expect(config.server).toEqual({
    url: 'http://10.0.2.2:5173',
    cleartext: true,
    errorPath: 'offline.html',
  });
});

test('marks https live URLs as non-cleartext', () => {
  const config = resolveMobileConfig({ CAPACITOR_APP_URL: 'https://notes.example.com/' });
  expect(config.server).toEqual({
    url: 'https://notes.example.com',
    cleartext: false,
    errorPath: 'offline.html',
  });
});

test('rejects non-http(s) URLs so bad env cannot silently produce a broken shell', () => {
  expect(() => resolveMobileConfig({ CAPACITOR_APP_URL: 'javascript:alert(1)' })).toThrow(
    /Invalid Capacitor URL/,
  );
  expect(() => resolveMobileConfig({ CAPACITOR_SERVER_URL: 'file:///tmp/index.html' })).toThrow(
    /Invalid Capacitor URL/,
  );
});
