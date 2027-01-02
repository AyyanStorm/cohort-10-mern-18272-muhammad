import { createVersionWatcher } from './liveVersion.js';
import { decideAndroidBack, OVERLAY_SELECTOR } from './nativeBack.js';
import { buildInAppCallbackPath } from './nativeOAuth.js';
import { initNativeNotificationActions } from './nativeNotifications.js';
import { isNativeShell } from './nativePlatform.js';
import { statusBarForTheme } from './statusBar.js';

/**
 * Attaches native-only behaviour inside the Capacitor WebView. Dynamically
 * imported by main.jsx only when running natively, so the browser bundle never
 * loads native plugins.
 */
export async function initNativeShell() {
  if (!isNativeShell()) return () => {};

  const [{ App }, { StatusBar, Style }, { SplashScreen }] = await Promise.all([
    import('@capacitor/app'),
    import('@capacitor/status-bar'),
    import('@capacitor/splash-screen'),
  ]);

  const watcher = createVersionWatcher();
  await watcher.prime();
  // Keep checking while the app stays open, but never reload mid-edit or while
  // a modal is open; the next tick after the user finishes will pick it up.
  watcher.start(30_000, {
    canCheck: () => {
      const active = document.activeElement;
      if (
        active &&
        (active.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName))
      ) {
        return false;
      }
      return !document.querySelector(OVERLAY_SELECTOR);
    },
  });

  const applyStatusBar = async () => {
    const theme = document.documentElement.dataset.theme;
    const { style, color } = statusBarForTheme(theme);
    try {
      await StatusBar.setStyle({ style: style === 'LIGHT' ? Style.Light : Style.Dark });
    } catch {
      // Status bar styling is best effort on unsupported platforms.
    }
    try {
      // No effect on Android 15+ edge-to-edge; the page paints behind the bar.
      await StatusBar.setBackgroundColor({ color });
    } catch {
      // Best effort only.
    }
  };

  const handles = [];

  const notificationActionHandle = await initNativeNotificationActions();
  if (notificationActionHandle) handles.push(notificationActionHandle);

  handles.push(
    await App.addListener('backButton', ({ canGoBack }) => {
      const hasOverlay = Boolean(document.querySelector(OVERLAY_SELECTOR));
      const decision = decideAndroidBack({
        hasOverlay,
        canGoBack,
        historyLength: window.history.length,
      });
      if (decision === 'close-overlay') {
        document.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
        );
        return;
      }
      if (decision === 'history-back') {
        window.history.back();
        return;
      }
      App.exitApp();
    }),
  );

  handles.push(
    await App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) watcher.check();
    }),
  );

  handles.push(
    await App.addListener('appUrlOpen', ({ url }) => {
      const target = buildInAppCallbackPath(url);
      if (!target) return;
      import('@capacitor/browser')
        .then(({ Browser }) => Browser.close())
        .catch(() => {})
        .finally(() => {
          window.location.replace(`${window.location.origin}${target}`);
        });
    }),
  );

  const onVisibilityChange = () => {
    if (!document.hidden) watcher.check();
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  const onOnline = () => {
    watcher.check();
  };
  window.addEventListener('online', onOnline);

  const onThemeChanged = () => {
    applyStatusBar();
  };
  window.addEventListener('memospace:theme-changed', onThemeChanged);

  await applyStatusBar();
  try {
    await SplashScreen.hide();
  } catch {
    // Splash is already hidden or unavailable.
  }

  return () => {
    for (const handle of handles) {
      try {
        handle?.remove?.();
      } catch {
        // Listener already removed.
      }
    }
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('memospace:theme-changed', onThemeChanged);
    watcher.stop();
  };
}

export default initNativeShell;
