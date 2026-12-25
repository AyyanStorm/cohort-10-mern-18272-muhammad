import { decideAndroidBack, OVERLAY_SELECTOR } from '../utils/nativeBack.js';
import { isNativeShell } from '../utils/nativePlatform.js';
import { statusBarForTheme } from '../utils/statusBar.js';

describe('decideAndroidBack', () => {
  test('closes an open overlay first even when history is available', () => {
    expect(decideAndroidBack({ hasOverlay: true, canGoBack: true, historyLength: 5 })).toBe(
      'close-overlay',
    );
  });

  test('navigates back when there is history', () => {
    expect(decideAndroidBack({ hasOverlay: false, canGoBack: true, historyLength: 1 })).toBe(
      'history-back',
    );
    expect(decideAndroidBack({ hasOverlay: false, canGoBack: false, historyLength: 2 })).toBe(
      'history-back',
    );
  });

  test('exits only at the root with no history', () => {
    expect(decideAndroidBack({ hasOverlay: false, canGoBack: false, historyLength: 1 })).toBe(
      'exit-app',
    );
    expect(decideAndroidBack()).toBe('exit-app');
  });

  test('overlay selector covers dialogs, mobile nav sheet, mobile sidebar and profile menu', () => {
    expect(OVERLAY_SELECTOR).toContain('[role="dialog"]');
    expect(OVERLAY_SELECTOR).toContain('.mobile-bottom-nav__scrim');
    expect(OVERLAY_SELECTOR).toContain('.sidebar--open');
    expect(OVERLAY_SELECTOR).toContain('.profile-menu__panel');
  });
});

describe('statusBarForTheme', () => {
  test('returns DARK for dark and unknown themes', () => {
    expect(statusBarForTheme('dark')).toEqual({ style: 'DARK', color: '#111315' });
    expect(statusBarForTheme('light')).toEqual({ style: 'LIGHT', color: '#F5F3EE' });
    expect(statusBarForTheme(undefined)).toEqual({ style: 'DARK', color: '#111315' });
    expect(statusBarForTheme('sepia')).toEqual({ style: 'DARK', color: '#111315' });
  });
});

describe('isNativeShell', () => {
  test('is false without Capacitor or when isNativePlatform is false', () => {
    expect(isNativeShell({})).toBe(false);
    expect(isNativeShell({ Capacitor: { isNativePlatform: () => false } })).toBe(false);
    expect(isNativeShell(null)).toBe(false);
  });

  test('is true when Capacitor reports native', () => {
    expect(isNativeShell({ Capacitor: { isNativePlatform: () => true } })).toBe(true);
  });
});
