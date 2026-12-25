export const OVERLAY_SELECTOR =
  '[role="dialog"], .mobile-bottom-nav__scrim, .sidebar--open, .profile-menu__panel';

export function decideAndroidBack({
  hasOverlay = false,
  canGoBack = false,
  historyLength = 0,
} = {}) {
  if (hasOverlay) return 'close-overlay';
  if (canGoBack || historyLength > 1) return 'history-back';
  return 'exit-app';
}

export default decideAndroidBack;
