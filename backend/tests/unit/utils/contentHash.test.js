import { createHash } from 'node:crypto';
import { expect } from 'chai';

import { contentHash } from '../../../src/utils/contentHash.js';

describe('contentHash', () => {
  it('returns a 64-character sha-256 hex digest', () => {
    const hash = contentHash('Title', '<p>Body</p>');
    expect(hash).to.match(/^[a-f0-9]{64}$/);
    expect(hash).to.equal(createHash('sha256').update('Title\u0000<p>Body</p>').digest('hex'));
  });

  it('is stable for the same input and changes with either field', () => {
    expect(contentHash('A', 'B')).to.equal(contentHash('A', 'B'));
    expect(contentHash('A', 'B')).to.not.equal(contentHash('A', 'C'));
    expect(contentHash('A', 'B')).to.not.equal(contentHash('C', 'B'));
  });

  it('does not let the separator be faked by shifting characters', () => {
    expect(contentHash('ab', 'c')).to.not.equal(contentHash('a', 'bc'));
  });

  it('treats missing values as empty strings', () => {
    expect(contentHash(undefined, undefined)).to.equal(contentHash('', ''));
    expect(contentHash(null, '<p>x</p>')).to.equal(contentHash('', '<p>x</p>'));
  });
});
