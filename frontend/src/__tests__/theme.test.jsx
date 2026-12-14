import {
  THEME_STORAGE_KEY,
  getStoredTheme,
  initTheme,
  resolveTheme,
  setThemeChoice,
} from '../utils/theme.js';

describe('theme utilities', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  it('defaults to the system choice when nothing is stored', () => {
    expect(getStoredTheme()).toBe('system');
  });

  it('resolves the system choice from prefers-color-scheme', () => {
    const original = window.matchMedia;
    window.matchMedia = jest.fn((query) => ({
      matches: query === '(prefers-color-scheme: dark)',
      addEventListener: jest.fn(),
    }));

    expect(resolveTheme('system')).toBe('dark');
    expect(resolveTheme('light')).toBe('light');
    expect(resolveTheme('dark')).toBe('dark');
    window.matchMedia = original;
  });

  it('stores the choice under "theme" and writes data-theme', () => {
    setThemeChoice('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    setThemeChoice('light');
    expect(window.localStorage.getItem('theme')).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('initTheme applies the stored choice on boot', () => {
    window.localStorage.setItem('theme', 'dark');
    expect(initTheme()).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });
});
