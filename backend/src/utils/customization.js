// Shared appearance palettes for folders/categories and tags. Stored values are
// validated against these allow-lists so the API never persists arbitrary CSS.
export const CUSTOMIZATION_COLORS = [
  '#E16A3A',
  '#DDAE61',
  '#75B798',
  '#4FB3A9',
  '#6EA8D8',
  '#9A8CE0',
  '#E17A78',
  '#91999F',
];

// Named icons are rendered as inline SVGs by the frontend (no emoji-font
// dependency). Folder icons may also store a single emoji/emoji sequence.
export const FOLDER_ICON_KEYS = [
  'briefcase',
  'home',
  'book',
  'bulb',
  'target',
  'star',
  'heart',
  'cart',
  'plane',
  'camera',
  'music',
  'brain',
  'seedling',
  'wrench',
  'coffee',
];

const EMOJI_SEQUENCE =
  /^(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*|[\u{1F1E6}-\u{1F1FF}]{2})$/u;

export function isValidFolderIcon(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 16) return false;
  if (FOLDER_ICON_KEYS.includes(trimmed)) return true;
  return EMOJI_SEQUENCE.test(trimmed);
}

export const NOTEBOOK_COVERS = [
  'ember',
  'amber',
  'moss',
  'teal',
  'sky',
  'violet',
  'rose',
  'slate',
];

export default { CUSTOMIZATION_COLORS, FOLDER_ICON_KEYS, NOTEBOOK_COVERS, isValidFolderIcon };
