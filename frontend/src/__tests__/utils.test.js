import { getErrorMessage } from '../utils/errors.js';
import { formatDate, htmlToText } from '../utils/format.js';
import { clearToken, getToken, setToken } from '../utils/storage.js';

describe('storage helpers', () => {
  beforeEach(() => window.localStorage.clear());

  it('stores, reads and clears the token', () => {
    expect(getToken()).toBeNull();
    setToken('abc');
    expect(getToken()).toBe('abc');
    clearToken();
    expect(getToken()).toBeNull();
  });
});

describe('getErrorMessage', () => {
  it('prefers the API error message', () => {
    expect(getErrorMessage({ response: { data: { error: { message: 'Nope' } } } }, 'fallback')).toBe('Nope');
  });

  it('falls back to the error message and then the default', () => {
    expect(getErrorMessage(new Error('Boom'), 'fallback')).toBe('Boom');
    expect(getErrorMessage({}, 'fallback')).toBe('fallback');
    expect(getErrorMessage(undefined)).toBe('Something went wrong');
  });
});

describe('format helpers', () => {
  it('formats valid dates and passes through invalid input', () => {
    expect(formatDate('2026-01-02T10:00:00.000Z')).toMatch(/Jan 2, 2026/);
    expect(formatDate('')).toBe('');
    expect(formatDate(undefined)).toBe('');
  });

  it('converts HTML to readable text', () => {
    expect(htmlToText('<p>one</p><p>two</p>')).toBe('one two');
    expect(htmlToText('')).toBe('');
    expect(htmlToText(null)).toBe('');
  });
});
