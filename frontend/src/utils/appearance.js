const STORAGE_PREFIX = 'memospace.appearance.';
const THEME_EVENT = 'memospace:theme-changed';

export const ACCENT_COLORS = [
  {
    id: 'ember',
    name: 'Ember',
    color: '#E16A3A',
    hover: '#F07A4A',
    darkSubtle: '#38231B',
    lightSubtle: '#F8E5DC',
    lightLink: '#B24A22',
  },
  {
    id: 'ocean',
    name: 'Ocean',
    color: '#4F9CF9',
    hover: '#6BAEFC',
    darkSubtle: '#16283F',
    lightSubtle: '#E3EFFD',
    lightLink: '#2563A6',
  },
  {
    id: 'sage',
    name: 'Sage',
    color: '#75B798',
    hover: '#8AC4A8',
    darkSubtle: '#1B3127',
    lightSubtle: '#E4F3EA',
    lightLink: '#2E7D57',
  },
  {
    id: 'violet',
    name: 'Violet',
    color: '#A78BFA',
    hover: '#B9A2FC',
    darkSubtle: '#2A2142',
    lightSubtle: '#EEE9FD',
    lightLink: '#6D4AC4',
  },
  {
    id: 'rose',
    name: 'Rose',
    color: '#E17A78',
    hover: '#EC908E',
    darkSubtle: '#3A2020',
    lightSubtle: '#FBEAE9',
    lightLink: '#B24846',
  },
  {
    id: 'gold',
    name: 'Gold',
    color: '#DDAE61',
    hover: '#E8BE78',
    darkSubtle: '#332816',
    lightSubtle: '#F8EEDC',
    lightLink: '#8A631F',
  },
];

export const COLOR_THEMES = [
  { id: 'midnight', name: 'Midnight', swatch: '#111315' },
  {
    id: 'slate',
    name: 'Slate',
    swatch: '#181D22',
    dark: { bg: '#0D1013', secondary: '#14181C', card: '#181D22', elevated: '#222930', border: '#303942', subtle: '#262E36', glow: 'rgba(130, 160, 180, 0.10)' },
    light: { bg: '#F1F3F5', secondary: '#E7EAEE', card: '#FFFFFF', elevated: '#F6F8FA', border: '#CDD3DA', subtle: '#E2E6EB', glow: 'rgba(90, 120, 145, 0.08)' },
  },
  {
    id: 'ocean',
    name: 'Ocean',
    swatch: '#141F33',
    dark: { bg: '#0B1220', secondary: '#10192A', card: '#141F33', elevated: '#1B2A44', border: '#2A3D5A', subtle: '#1E2E47', glow: 'rgba(79, 156, 249, 0.12)' },
    light: { bg: '#EEF4FB', secondary: '#E3ECF7', card: '#FFFFFF', elevated: '#F4F8FD', border: '#C6D6E8', subtle: '#DCE7F4', glow: 'rgba(79, 156, 249, 0.10)' },
  },
  {
    id: 'forest',
    name: 'Forest',
    swatch: '#18231E',
    dark: { bg: '#0E1512', secondary: '#131C18', card: '#18231E', elevated: '#203028', border: '#31453A', subtle: '#25352B', glow: 'rgba(117, 183, 152, 0.10)' },
    light: { bg: '#F0F5F0', secondary: '#E4EDE4', card: '#FFFFFF', elevated: '#F5F9F5', border: '#C8D9CB', subtle: '#DFEADE', glow: 'rgba(117, 183, 152, 0.10)' },
  },
  {
    id: 'plum',
    name: 'Plum',
    swatch: '#211A2C',
    dark: { bg: '#120F18', secondary: '#191421', card: '#211A2C', elevated: '#2B2238', border: '#3C314A', subtle: '#2D2439', glow: 'rgba(167, 139, 250, 0.12)' },
    light: { bg: '#F6F1F8', secondary: '#ECE4F0', card: '#FFFFFF', elevated: '#FAF7FC', border: '#D8CCDF', subtle: '#E8DFEE', glow: 'rgba(167, 139, 250, 0.10)' },
  },
  {
    id: 'sand',
    name: 'Sand',
    swatch: '#231E18',
    dark: { bg: '#15120E', secondary: '#1C1813', card: '#231E18', elevated: '#2D261E', border: '#42382C', subtle: '#322A20', glow: 'rgba(221, 174, 97, 0.10)' },
    light: { bg: '#F7F2E7', secondary: '#EFE7D6', card: '#FFFDF8', elevated: '#FBF6EC', border: '#DCD0B9', subtle: '#EEE4CF', glow: 'rgba(221, 174, 97, 0.12)' },
  },
];

export const FONT_CHOICES = [
  { id: 'inter', name: 'Inter / system', stack: "'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
  { id: 'serif', name: 'Editorial serif', stack: "Georgia, 'Iowan Old Style', 'Times New Roman', serif" },
  { id: 'humanist', name: 'Humanist', stack: "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif" },
  { id: 'mono', name: 'Monospace', stack: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' },
];

export const FONT_SIZES = [
  { id: 'small', name: 'Small', px: 14 },
  { id: 'medium', name: 'Default', px: 16 },
  { id: 'large', name: 'Large', px: 18 },
];

export const EDITOR_WIDTHS = [
  { id: 'default', name: 'Default' },
  { id: 'focused', name: 'Focused' },
  { id: 'wide', name: 'Wide' },
  { id: 'full', name: 'Full width' },
];

export const DENSITIES = [
  { id: 'comfortable', name: 'Comfortable' },
  { id: 'compact', name: 'Compact' },
];

export const DEFAULT_APPEARANCE = {
  accent: 'ember',
  colorTheme: 'midnight',
  font: 'inter',
  fontSize: 'medium',
  editorWidth: 'default',
  density: 'comfortable',
};

const TOKEN_VARS = [
  '--bg-primary',
  '--bg-secondary',
  '--surface-card',
  '--surface-elevated',
  '--border-primary',
  '--border-subtle',
  '--bg-gradient',
  '--accent-primary',
  '--accent-hover',
  '--accent-subtle',
  '--link',
  '--link-hover',
  '--font-body',
  '--font-heading',
  '--ring',
  '--editor-focus-ring',
  '--ai-border',
];

let activeSettings = null;
let themeListenerAttached = false;

function storageKey(userId) {
  return `${STORAGE_PREFIX}${userId ?? 'guest'}`;
}

function byId(list, id) {
  return list.find((item) => item.id === id) || null;
}

export function normalizeAppearance(raw) {
  const value = raw && typeof raw === 'object' ? raw : {};
  return {
    accent: byId(ACCENT_COLORS, value.accent) ? value.accent : DEFAULT_APPEARANCE.accent,
    colorTheme: byId(COLOR_THEMES, value.colorTheme) ? value.colorTheme : DEFAULT_APPEARANCE.colorTheme,
    font: byId(FONT_CHOICES, value.font) ? value.font : DEFAULT_APPEARANCE.font,
    fontSize: byId(FONT_SIZES, value.fontSize) ? value.fontSize : DEFAULT_APPEARANCE.fontSize,
    editorWidth: byId(EDITOR_WIDTHS, value.editorWidth) ? value.editorWidth : DEFAULT_APPEARANCE.editorWidth,
    density: byId(DENSITIES, value.density) ? value.density : DEFAULT_APPEARANCE.density,
  };
}

export function getAppearance(userId) {
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    return normalizeAppearance(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...DEFAULT_APPEARANCE };
  }
}

function resolvedTheme() {
  return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
}

function clearTokenVars(root) {
  for (const token of TOKEN_VARS) root.style.removeProperty(token);
}

function attachThemeListener() {
  if (themeListenerAttached || typeof window === 'undefined') return;
  window.addEventListener(THEME_EVENT, () => {
    if (activeSettings) applyAppearance(activeSettings);
  });
  themeListenerAttached = true;
}

export function applyAppearance(rawSettings) {
  if (typeof document === 'undefined') return normalizeAppearance(rawSettings);
  const settings = normalizeAppearance(rawSettings);
  activeSettings = settings;
  attachThemeListener();

  const root = document.documentElement;
  clearTokenVars(root);

  const theme = resolvedTheme();
  const accent = byId(ACCENT_COLORS, settings.accent);
  const themePreset = byId(COLOR_THEMES, settings.colorTheme);
  const font = byId(FONT_CHOICES, settings.font);
  const fontSize = byId(FONT_SIZES, settings.fontSize);

  root.setAttribute('data-accent', settings.accent);
  root.setAttribute('data-color-theme', settings.colorTheme);
  root.setAttribute('data-font', settings.font);
  root.setAttribute('data-font-size', settings.fontSize);
  root.setAttribute('data-editor-width', settings.editorWidth);
  root.setAttribute('data-density', settings.density);

  if (themePreset && (themePreset.dark || themePreset.light)) {
    const palette = theme === 'light' ? themePreset.light : themePreset.dark;
    if (palette) {
      root.style.setProperty('--bg-primary', palette.bg);
      root.style.setProperty('--bg-secondary', palette.secondary);
      root.style.setProperty('--surface-card', palette.card);
      root.style.setProperty('--surface-elevated', palette.elevated);
      root.style.setProperty('--border-primary', palette.border);
      root.style.setProperty('--border-subtle', palette.subtle);
      root.style.setProperty(
        '--bg-gradient',
        `radial-gradient(58% 46% at 86% 0%, ${palette.glow} 0%, rgba(0, 0, 0, 0) 64%), linear-gradient(160deg, ${palette.bg} 0%, ${palette.secondary} 55%, ${palette.bg} 100%)`,
      );
    }
  }

  if (accent) {
    root.style.setProperty('--accent-primary', accent.color);
    root.style.setProperty('--accent-hover', accent.hover);
    root.style.setProperty('--accent-subtle', theme === 'light' ? accent.lightSubtle : accent.darkSubtle);
    root.style.setProperty('--link', theme === 'light' ? accent.lightLink : accent.color);
    root.style.setProperty('--link-hover', theme === 'light' ? accent.lightLink : accent.hover);
    root.style.setProperty('--ring', `0 0 0 3px color-mix(in srgb, ${accent.color} 22%, transparent)`);
    root.style.setProperty('--editor-focus-ring', `color-mix(in srgb, ${accent.color} 30%, transparent)`);
    root.style.setProperty('--ai-border', `color-mix(in srgb, ${accent.color} 32%, transparent)`);
  }

  if (font) {
    root.style.setProperty('--font-body', font.stack);
    root.style.setProperty('--font-heading', font.stack);
  }

  if (fontSize) {
    root.style.fontSize = `${fontSize.px}px`;
  }

  return settings;
}

export function applyAppearanceForUser(userId) {
  return applyAppearance(getAppearance(userId));
}

export function saveAppearance(userId, patch) {
  const next = normalizeAppearance({ ...getAppearance(userId), ...(patch || {}) });
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(next));
  } catch {
    // Storage may be blocked; the appearance still applies for this view.
  }
  applyAppearance(next);
  return next;
}

export function resetAppearance() {
  activeSettings = null;
  if (typeof document === 'undefined') return;
  clearTokenVars(document.documentElement);
  const root = document.documentElement;
  root.removeAttribute('data-accent');
  root.removeAttribute('data-color-theme');
  root.removeAttribute('data-font');
  root.removeAttribute('data-font-size');
  root.removeAttribute('data-editor-width');
  root.removeAttribute('data-density');
  root.style.removeProperty('font-size');
}

export default {
  ACCENT_COLORS,
  COLOR_THEMES,
  FONT_CHOICES,
  FONT_SIZES,
  EDITOR_WIDTHS,
  DENSITIES,
  DEFAULT_APPEARANCE,
  normalizeAppearance,
  getAppearance,
  applyAppearance,
  applyAppearanceForUser,
  saveAppearance,
  resetAppearance,
};
