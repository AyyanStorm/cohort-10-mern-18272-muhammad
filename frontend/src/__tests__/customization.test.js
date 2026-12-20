import {
  CUSTOMIZATION_COLORS,
  FOLDER_ICONS,
  hexToRgba,
  safeColor,
  safeIcon,
  tagChipStyle,
} from '../utils/customization.js';

describe('customization helpers', () => {
  it('exposes unique valid colour and folder icon palettes', () => {
    const colors = CUSTOMIZATION_COLORS.map((color) => color.value);
    expect(new Set(colors).size).toBe(colors.length);
    expect(colors.every((value) => /^#[0-9A-F]{6}$/.test(value))).toBe(true);

    const icons = FOLDER_ICONS.map((icon) => icon.value);
    expect(new Set(icons).size).toBe(icons.length);
    expect(icons).toContain('briefcase');
  });

  it('accepts only palette values and safe emoji from the API', () => {
    expect(safeColor('#e16a3a')).toBe('#E16A3A');
    expect(safeColor('#FF00FF')).toBeNull();
    expect(safeColor('red')).toBeNull();
    expect(safeColor(null)).toBeNull();
    expect(safeIcon('briefcase')).toBe('briefcase');
    expect(safeIcon('🚀')).toBe('🚀');
    expect(safeIcon('<script>')).toBeNull();
    expect(safeIcon('emoji')).toBeNull();
    expect(safeColor('fake')).toBeNull();
  });

  it('builds tinted tag chip styles only for valid colours', () => {
    expect(tagChipStyle('#6EA8D8')).toEqual({
      borderColor: 'rgba(110, 168, 216, 0.55)',
      backgroundColor: 'rgba(110, 168, 216, 0.16)',
    });
    expect(tagChipStyle('#000000')).toBeUndefined();
    expect(tagChipStyle(undefined)).toBeUndefined();
    expect(hexToRgba('#6EA8D8', 0.5)).toBe('rgba(110, 168, 216, 0.5)');
  });
});
