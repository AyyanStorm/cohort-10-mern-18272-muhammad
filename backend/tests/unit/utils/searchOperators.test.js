import { expect } from 'chai';

import {
  hasStructuredOperators,
  parseDateOperator,
  parseSearchQuery,
} from '../../../src/utils/searchOperators.js';

describe('search operator parser', () => {
  it('extracts operators and leaves the free text intact', () => {
    const parsed = parseSearchQuery(
      'quarterly plan tag:"Client Work" folder:Notes is:pinned created:>=2026-12-01 updated:2026-12-20..2026-12-25',
    );

    expect(parsed.text).to.equal('quarterly plan');
    expect(parsed.tags).to.deep.equal(['Client Work']);
    expect(parsed.folders).to.deep.equal(['Notes']);
    expect(parsed.flags).to.deep.equal({ pinned: true });
    expect(parsed.created).to.deep.equal({
      fromValue: '2026-12-01 00:00:00',
      fromInclusive: true,
    });
    expect(parsed.updated).to.deep.equal({
      fromValue: '2026-12-20 00:00:00',
      fromInclusive: true,
      toValue: '2026-12-25 23:59:59.999',
      toInclusive: true,
    });
    expect(hasStructuredOperators(parsed)).to.equal(true);
  });

  it('supports category alias, flags, and multiple operator values', () => {
    const parsed = parseSearchQuery(
      'draft category:"Deep Work" tag:work tag:urgent is:favourite is:locked is:archived',
    );

    expect(parsed.text).to.equal('draft');
    expect(parsed.folders).to.deep.equal(['Deep Work']);
    expect(parsed.tags).to.deep.equal(['work', 'urgent']);
    expect(parsed.flags).to.deep.equal({
      favorite: true,
      locked: true,
      archived: true,
    });
  });

  it('parses single dates and comparison operators', () => {
    expect(parseDateOperator('2026-12-20')).to.deep.equal({
      fromValue: '2026-12-20 00:00:00',
      fromInclusive: true,
      toValue: '2026-12-20 23:59:59.999',
      toInclusive: true,
    });
    expect(parseDateOperator('>2026-12-20')).to.deep.equal({
      fromValue: '2026-12-20 23:59:59.999',
      fromInclusive: false,
    });
    expect(parseDateOperator('<2026-12-20')).to.deep.equal({
      toValue: '2026-12-20 00:00:00',
      toInclusive: false,
    });
    expect(parseDateOperator('<=2026-12-20')).to.deep.equal({
      toValue: '2026-12-20 23:59:59.999',
      toInclusive: true,
    });
    expect(parseDateOperator('not-a-date')).to.equal(null);
    expect(parseDateOperator('2026-02-31')).to.equal(null);
  });

  it('leaves malformed operators in the free text instead of dropping them', () => {
    const parsed = parseSearchQuery('created:nope foo:bar plain');
    expect(parsed.text).to.equal('created:nope foo:bar plain');
    expect(parsed.created).to.equal(null);
    expect(hasStructuredOperators(parsed)).to.equal(false);
  });

  it('handles non-string input safely', () => {
    const parsed = parseSearchQuery(null);
    expect(parsed.text).to.equal('');
    expect(parsed.tags).to.deep.equal([]);
    expect(parsed.folders).to.deep.equal([]);
    expect(hasStructuredOperators(parsed)).to.equal(false);
  });
});
