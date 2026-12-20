import { expect } from 'chai';

import {
  damerauLevenshtein,
  fuzzySearchTokens,
  fuzzyThreshold,
  scoreFuzzyNote,
  stripHtml,
  tokenizeWords,
} from '../../../src/utils/fuzzy.js';

describe('fuzzy search helper', () => {
  it('computes edit distance including adjacent transpositions', () => {
    expect(damerauLevenshtein('pagination', 'paginaton')).to.equal(1);
    expect(damerauLevenshtein('plna', 'plan')).to.equal(1);
    expect(damerauLevenshtein('plan', 'plan')).to.equal(0);
    expect(damerauLevenshtein('meeting', 'meating')).to.equal(1);
  });

  it('only considers tokens of four or more characters', () => {
    expect(fuzzyThreshold('abc')).to.equal(0);
    expect(fuzzyThreshold('plan')).to.equal(1);
    expect(fuzzyThreshold('pagination')).to.equal(2);
    expect(fuzzySearchTokens('go quarterly plna')).to.deep.equal(['quarterly', 'plna']);
  });

  it('scores notes only when every search token has a close word', () => {
    const words = tokenizeWords('Quarterly planning meeting notes budget');
    expect(scoreFuzzyNote(['quartrly', 'planing'], words)).to.equal(2);
    expect(scoreFuzzyNote(['quartrly', 'zebra'], words)).to.equal(null);
    expect(scoreFuzzyNote([], words)).to.equal(null);
  });

  it('strips html and script content before tokenizing', () => {
    const plain = stripHtml(
      '<p>Hello <b>world</b></p><script>alert("ignore")</script><style>.x{}</style>',
    );
    expect(plain).to.not.include('ignore');
    expect(plain).to.not.include('<');
    expect(tokenizeWords(plain)).to.include('hello');
  });
});
