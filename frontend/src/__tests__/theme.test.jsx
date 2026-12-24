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

  it('defaults to the dark theme when nothing is stored', () => {
    expect(getStoredTheme()).toBe('dark');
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

  it('keeps the theme-color meta in step with the resolved theme', () => {
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    document.head.appendChild(meta);

    setThemeChoice('dark');
    expect(meta.getAttribute('content')).toBe('#111315');

    setThemeChoice('light');
    expect(meta.getAttribute('content')).toBe('#F5F3EE');

    meta.remove();
  });

  it('applies a dark-mode toggle immediately in environments without the ink overlay', () => {
    setThemeChoice('light');
    const onComplete = jest.fn();
    expect(setThemeChoice('dark', { animateDark: true, origin: { x: 10, y: 10 }, onComplete })).toBe('dark');
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(document.querySelector('.theme-ink-splash')).toBeNull();
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
