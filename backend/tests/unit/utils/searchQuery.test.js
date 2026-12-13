import { expect } from 'chai';

import { buildBooleanSearch, sanitizeSearchTerm } from '../../../src/utils/searchQuery.js';

describe('searchQuery', function () {
  describe('sanitizeSearchTerm', function () {
    it('returns an empty string for non-string input', function () {
      expect(sanitizeSearchTerm(null)).to.equal('');
      expect(sanitizeSearchTerm(undefined)).to.equal('');
      expect(sanitizeSearchTerm(42)).to.equal('');
    });

    it('strips every boolean-mode operator', function () {
      expect(sanitizeSearchTerm('+plus')).to.equal('plus');
      expect(sanitizeSearchTerm('-minus')).to.equal('minus');
      expect(sanitizeSearchTerm('@home')).to.equal('home');
      expect(sanitizeSearchTerm('(draft)')).to.equal('draft');
      expect(sanitizeSearchTerm('<tag>')).to.equal('tag');
      expect(sanitizeSearchTerm('~fuzzy')).to.equal('fuzzy');
      expect(sanitizeSearchTerm('wild*')).to.equal('wild');
      expect(sanitizeSearchTerm('"quoted phrase"')).to.equal('quoted phrase');
    });

    it('turns an operator glued to a word into a plain word', function () {
      expect(sanitizeSearchTerm('c++')).to.equal('c');
      expect(sanitizeSearchTerm('node@work')).to.equal('node work');
    });

    it('collapses whitespace left behind by stripped characters', function () {
      expect(sanitizeSearchTerm('  alpha   beta  ')).to.equal('alpha beta');
      expect(sanitizeSearchTerm('a - b  (c)')).to.equal('a b c');
    });

    it('returns an empty string when only operators were typed', function () {
      expect(sanitizeSearchTerm('+++ --- @@@')).to.equal('');
      expect(sanitizeSearchTerm('   ')).to.equal('');
    });
  });

  describe('buildBooleanSearch', function () {
    it('appends a wildcard to every remaining token', function () {
      expect(buildBooleanSearch('pagin notes')).to.equal('+pagin* +notes*');
    });

    it('sanitises operators before adding wildcards', function () {
      // "c" is a single character: below ngram_token_size, so it is dropped.
      expect(buildBooleanSearch('c++ (draft)')).to.equal('+draft*');
      expect(buildBooleanSearch('-weekend @home')).to.equal('+weekend* +home*');
    });

    it('drops one-character words that the ngram index cannot match', function () {
      expect(buildBooleanSearch('a')).to.equal('');
      expect(buildBooleanSearch('a beta')).to.equal('+beta*');
    });

    it('returns an empty string when nothing searchable is left', function () {
      expect(buildBooleanSearch('')).to.equal('');
      expect(buildBooleanSearch('***')).to.equal('');
      expect(buildBooleanSearch(null)).to.equal('');
    });
  });
});
