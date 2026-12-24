import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import AppearanceCard from '../components/AppearanceCard.jsx';
import {
  applyAppearance,
  applyAppearanceForUser,
  getAppearance,
  normalizeAppearance,
  resetAppearance,
  saveAppearance,
} from '../utils/appearance.js';

describe('appearance customization', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('style');
    resetAppearance();
  });

  it('normalizes unknown values back to defaults', () => {
    expect(
      normalizeAppearance({
        accent: 'neon',
        colorTheme: 'nope',
        font: 'comic',
        fontSize: 'huge',
        editorWidth: 'tiny',
        density: 'sparse',
      }),
    ).toEqual({
      accent: 'ember',
      colorTheme: 'midnight',
      font: 'inter',
      fontSize: 'medium',
      editorWidth: 'default',
      density: 'comfortable',
    });
  });

  it('persists settings per user and applies tokens/attributes', () => {
    const next = saveAppearance(42, { accent: 'ocean', colorTheme: 'forest', fontSize: 'large', density: 'compact' });
    expect(next.accent).toBe('ocean');
    expect(getAppearance(42).colorTheme).toBe('forest');
    expect(getAppearance(7)).toMatchObject({ accent: 'ember', colorTheme: 'midnight' });

    const root = document.documentElement;
    expect(root.getAttribute('data-accent')).toBe('ocean');
    expect(root.getAttribute('data-color-theme')).toBe('forest');
    expect(root.getAttribute('data-font-size')).toBe('large');
    expect(root.getAttribute('data-density')).toBe('compact');
    expect(root.style.fontSize).toBe('18px');
    expect(root.style.getPropertyValue('--accent-primary')).toBe('#4F9CF9');
  });

  it('reapplies light/dark palette variants when the theme changes', () => {
    document.documentElement.setAttribute('data-theme', 'dark');
    applyAppearance({ colorTheme: 'ocean' });
    expect(document.documentElement.style.getPropertyValue('--bg-primary')).toBe('#0B1220');

    document.documentElement.setAttribute('data-theme', 'light');
    window.dispatchEvent(new CustomEvent('memospace:theme-changed', { detail: { resolved: 'light' } }));
    expect(document.documentElement.style.getPropertyValue('--bg-primary')).toBe('#EEF4FB');
  });

  it('renders the card and saves changes through the controls', async () => {
    applyAppearanceForUser(5);
    const user = userEvent.setup();
    render(<AppearanceCard userId={5} />);

    await user.click(screen.getByRole('button', { name: 'Violet accent' }));
    await user.selectOptions(screen.getByLabelText('Color theme'), 'plum');
    await user.selectOptions(screen.getByLabelText('Font'), 'serif');
    await user.selectOptions(screen.getByLabelText('Font size'), 'small');
    await user.selectOptions(screen.getByLabelText('Editor width'), 'focused');
    await user.click(screen.getByRole('button', { name: 'Compact' }));

    const stored = getAppearance(5);
    expect(stored).toMatchObject({
      accent: 'violet',
      colorTheme: 'plum',
      font: 'serif',
      fontSize: 'small',
      editorWidth: 'focused',
      density: 'compact',
    });
    expect(screen.getByRole('button', { name: 'Violet accent' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Compact' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'Reset' }));
    expect(getAppearance(5)).toMatchObject({ accent: 'ember', colorTheme: 'midnight', density: 'comfortable' });
  });
});
