export const CUSTOMIZATION_COLORS = [
  { value: '#E16A3A', label: 'Orange' },
  { value: '#DDAE61', label: 'Amber' },
  { value: '#75B798', label: 'Green' },
  { value: '#4FB3A9', label: 'Teal' },
  { value: '#6EA8D8', label: 'Blue' },
  { value: '#9A8CE0', label: 'Violet' },
  { value: '#E17A78', label: 'Rose' },
  { value: '#91999F', label: 'Slate' },
];

export const FOLDER_ICONS = [
  { value: 'briefcase', label: 'Briefcase' },
  { value: 'home', label: 'Home' },
  { value: 'book', label: 'Books' },
  { value: 'bulb', label: 'Light bulb' },
  { value: 'target', label: 'Target' },
  { value: 'star', label: 'Star' },
  { value: 'heart', label: 'Heart' },
  { value: 'cart', label: 'Cart' },
  { value: 'plane', label: 'Plane' },
  { value: 'camera', label: 'Camera' },
  { value: 'music', label: 'Music' },
  { value: 'brain', label: 'Brain' },
  { value: 'seedling', label: 'Seedling' },
  { value: 'wrench', label: 'Tool' },
  { value: 'coffee', label: 'Coffee' },
];

const EMOJI_SEQUENCE =
  /^(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*|[\u{1F1E6}-\u{1F1FF}]{2})$/u;

export function isPresetFolderIcon(value) {
  return FOLDER_ICONS.some((icon) => icon.value === value);
}

export function safeColor(value) {
  if (typeof value !== 'string') return null;
  const upper = value.toUpperCase();
  return CUSTOMIZATION_COLORS.some((color) => color.value === upper) ? upper : null;
}

export function safeIcon(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 16) return null;
  if (isPresetFolderIcon(trimmed)) return trimmed;
  return EMOJI_SEQUENCE.test(trimmed) ? trimmed : null;
}

export function hexToRgba(hex, alpha = 1) {
  const safe = safeColor(hex);
  if (!safe) return null;
  const r = Number.parseInt(safe.slice(1, 3), 16);
  const g = Number.parseInt(safe.slice(3, 5), 16);
  const b = Number.parseInt(safe.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function tagChipStyle(color) {
  const safe = safeColor(color);
  if (!safe) return undefined;
  return {
    borderColor: hexToRgba(safe, 0.55),
    backgroundColor: hexToRgba(safe, 0.16),
  };
}

export const NOTEBOOK_COVERS = [
  { value: 'ember', label: 'Ember', bg: '#38231B', border: '#E16A3A', text: '#F07A4A' },
  { value: 'amber', label: 'Amber', bg: '#2E2718', border: '#DDAE61', text: '#DDAE61' },
  { value: 'moss', label: 'Moss', bg: '#1E2A23', border: '#75B798', text: '#75B798' },
  { value: 'teal', label: 'Teal', bg: '#162A29', border: '#4FB3A9', text: '#4FB3A9' },
  { value: 'sky', label: 'Sky', bg: '#17232E', border: '#6EA8D8', text: '#6EA8D8' },
  { value: 'violet', label: 'Violet', bg: '#242036', border: '#9A8CE0', text: '#9A8CE0' },
  { value: 'rose', label: 'Rose', bg: '#2D1F21', border: '#E17A78', text: '#E17A78' },
  { value: 'slate', label: 'Slate', bg: '#24282B', border: '#91999F', text: '#91999F' },
];

export function safeCover(value) {
  return NOTEBOOK_COVERS.some((cover) => cover.value === value) ? value : null;
}

export function notebookCoverStyle(value) {
  const cover = NOTEBOOK_COVERS.find((item) => item.value === value);
  if (!cover) return undefined;
  return { backgroundColor: cover.bg, borderColor: cover.border, color: cover.text };
}

export function noteColorStyle(value) {
  const cover = NOTEBOOK_COVERS.find((item) => item.value === value);
  if (!cover) return undefined;
  return { backgroundColor: cover.bg, borderColor: cover.border };
}

export function folderIconStyle(color) {
  const safe = safeColor(color);
  return safe ? { color: safe } : undefined;
}

export function colorDotStyle(color) {
  const safe = safeColor(color);
  return safe ? { backgroundColor: safe } : undefined;
}
