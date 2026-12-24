import { act } from '@testing-library/react';

import {
  INK_REVEAL_MS,
  INK_TOTAL_MS,
  cancelThemeInk,
  playThemeInkSplash,
} from '../utils/themeInk.js';

describe('theme ink splash', () => {
  const originalUserAgent = navigator.userAgent;
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    jest.useFakeTimers();
    Object.defineProperty(window.navigator, 'userAgent', {
      value: 'Mozilla/5.0',
      configurable: true,
    });
    window.matchMedia = jest.fn(() => ({
      matches: false,
      addEventListener: jest.fn(),
    }));
  });

  afterEach(() => {
    cancelThemeInk();
    document.querySelectorAll('.theme-ink-splash').forEach((el) => el.remove());
    jest.useRealTimers();
    Object.defineProperty(window.navigator, 'userAgent', {
      value: originalUserAgent,
      configurable: true,
    });
    window.matchMedia = originalMatchMedia;
  });

  it('blooms ink from the tapped origin, reveals at cover, then cleans up', () => {
    const onReveal = jest.fn();
    const onComplete = jest.fn();

    playThemeInkSplash({ origin: { x: 120, y: 80 }, onReveal, onComplete });

    const overlay = document.querySelector('.theme-ink-splash');
    expect(overlay).not.toBeNull();
    expect(overlay).toHaveAttribute('aria-hidden', 'true');
    expect(overlay.style.getPropertyValue('--ink-x')).toBe('120px');
    expect(overlay.style.getPropertyValue('--ink-y')).toBe('80px');
    const backdrop = overlay.querySelector('.theme-ink-splash__backdrop');
    expect(backdrop).not.toBeNull();
    expect(backdrop.style.clipPath).toMatch(/^(path|polygon)\(/);
    expect(overlay.querySelectorAll('.theme-ink-splash__droplet')).toHaveLength(6);
    expect(overlay.querySelectorAll('.theme-ink-splash__ripple')).toHaveLength(3);
    expect(overlay.querySelector('.theme-ink-splash__wash')).not.toBeNull();
    expect(overlay).not.toHaveClass('theme-ink-splash--origin-clear');
    expect(onReveal).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(INK_REVEAL_MS);
    });
    expect(onReveal).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.theme-ink-splash')).not.toBeNull();

    act(() => {
      jest.advanceTimersByTime(INK_TOTAL_MS - INK_REVEAL_MS);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.theme-ink-splash')).toBeNull();
  });

  it('keeps a clear window around the switch when requested', () => {
    playThemeInkSplash({ origin: { x: 100, y: 60 }, keepOriginClear: true });
    const overlay = document.querySelector('.theme-ink-splash');
    expect(overlay).toHaveClass('theme-ink-splash--origin-clear');
  });

  it('never mounts the overlay when the visitor prefers reduced motion', () => {
    window.matchMedia = jest.fn(() => ({
      matches: true,
      addEventListener: jest.fn(),
    }));
    const onReveal = jest.fn();
    const onComplete = jest.fn();

    playThemeInkSplash({ onReveal, onComplete });

    expect(document.querySelector('.theme-ink-splash')).toBeNull();
    expect(onReveal).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('cancels an in-flight splash without running the reveal callback', () => {
    const onReveal = jest.fn();
    const onComplete = jest.fn();

    playThemeInkSplash({ onReveal, onComplete });
    expect(document.querySelector('.theme-ink-splash')).not.toBeNull();

    cancelThemeInk();
    expect(document.querySelector('.theme-ink-splash')).toBeNull();

    act(() => {
      jest.advanceTimersByTime(INK_TOTAL_MS);
    });
    expect(onReveal).not.toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();
  });
});
