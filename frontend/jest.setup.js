require('@testing-library/jest-dom');

// jsdom does not expose these globals, but react-router (and fetch-based code) need them.
const { TextDecoder, TextEncoder } = require('node:util');

if (typeof global.TextEncoder === 'undefined') {
  global.TextEncoder = TextEncoder;
}
if (typeof global.TextDecoder === 'undefined') {
  global.TextDecoder = TextDecoder;
}

// ProseMirror measures selection geometry after commands; jsdom has no layout,
// so give DOM nodes the empty geometry methods it expects.
if (typeof Node !== 'undefined') {
  if (!Node.prototype.getClientRects) Node.prototype.getClientRects = () => [];
  if (!Node.prototype.getBoundingClientRect) {
    Node.prototype.getBoundingClientRect = () => ({
      top: 0,
      left: 0,
      bottom: 0,
      right: 0,
      width: 0,
      height: 0,
      x: 0,
      y: 0,
    });
  }
}

if (typeof Range !== 'undefined') {
  const emptyRects = () => [];
  const emptyRect = () => ({
    top: 0,
    left: 0,
    bottom: 0,
    right: 0,
    width: 0,
    height: 0,
    x: 0,
    y: 0,
  });
  if (!Range.prototype.getClientRects) Range.prototype.getClientRects = emptyRects;
  if (!Range.prototype.getBoundingClientRect) Range.prototype.getBoundingClientRect = emptyRect;
}

if (typeof document !== 'undefined' && !document.elementFromPoint) {
  document.elementFromPoint = () => document.body;
}
