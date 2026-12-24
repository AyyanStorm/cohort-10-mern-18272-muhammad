import { cancelThemeInk, playThemeInkSplash } from './themeInk.js';

export const THEME_STORAGE_KEY = 'theme';
export const THEME_CHOICES = ['light', 'dark', 'system'];
export const SYSTEM_THEME_QUERY = '(prefers-color-scheme: dark)';
export const THEME_COLORS = { light: '#F5F3EE', dark: '#111315' };
export const DEFAULT_THEME = 'dark';

let systemWatcherAttached = false;

/** The stored choice ('light' | 'dark' | 'system'); MemoSpace defaults to dark. */
export function getStoredTheme() {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    return THEME_CHOICES.includes(value) ? value : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function systemPrefersDark() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(SYSTEM_THEME_QUERY).matches
    : false;
}

/** Turn a choice into the concrete theme written to data-theme. */
export function resolveTheme(choice) {
  return choice === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : choice;
}

export function applyTheme(choice) {
  const resolved = resolveTheme(choice);
  document.documentElement.setAttribute('data-theme', resolved);
  document.documentElement.style.colorScheme = resolved;
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute('content', THEME_COLORS[resolved] || THEME_COLORS.light);
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    // Appearance presets carry light/dark token variants, so let them reapply.
    window.dispatchEvent(new CustomEvent('memospace:theme-changed', { detail: { resolved } }));
  }
  return resolved;
}

export function setThemeChoice(choice, options = {}) {
  const next = THEME_CHOICES.includes(choice) ? choice : DEFAULT_THEME;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // Storage can be blocked; the theme still applies for this page view.
  }
  attachSystemWatcher();

  const resolved = resolveTheme(next);
  const previous = document.documentElement.getAttribute('data-theme');
  const shouldSplash = options?.animateDark === true && resolved === 'dark' && previous !== 'dark';

  if (!shouldSplash) {
    cancelThemeInk();
    return applyTheme(next);
  }

  // Keep the light UI visible for the first half of the splash so the ink has
  // something to cover; applyTheme runs under the ink at the reveal point.
  playThemeInkSplash({
    origin: options.origin,
    keepOriginClear: options.keepOriginClear === true,
    onReveal: () => applyTheme(next),
    onComplete: options.onComplete,
  });
  return resolved;
}

/**
 * Re-apply the resolved theme whenever the OS preference changes, but only
 * while the stored choice is 'system'. Safe to call more than once.
 */
export function attachSystemWatcher() {
  if (systemWatcherAttached || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return;
  }
  const media = window.matchMedia(SYSTEM_THEME_QUERY);
  const onChange = () => {
    if (getStoredTheme() === 'system') applyTheme('system');
  };
  if (typeof media.addEventListener === 'function') media.addEventListener('change', onChange);
  else if (typeof media.addListener === 'function') media.addListener(onChange);
  systemWatcherAttached = true;
}

export function initTheme() {
  const choice = getStoredTheme();
  applyTheme(choice);
  attachSystemWatcher();
  return choice;
}

export default { THEME_STORAGE_KEY, THEME_CHOICES, DEFAULT_THEME, getStoredTheme, resolveTheme, applyTheme, setThemeChoice, initTheme };
