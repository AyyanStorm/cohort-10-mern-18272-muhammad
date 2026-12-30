import { expect } from 'chai';

import { shouldRenewSession } from '../../../src/utils/sessionPolicy.js';

describe('shouldRenewSession', () => {
  const now = 1_000_000;

  it('does not renew a fresh token', () => {
    expect(shouldRenewSession({ iat: now, exp: now + 1000 }, now + 100)).to.equal(false);
  });

  it('renews after half the lifetime has elapsed', () => {
    expect(shouldRenewSession({ iat: now, exp: now + 1000 }, now + 501)).to.equal(true);
  });

  it('does not renew a token at exactly half-life', () => {
    expect(shouldRenewSession({ iat: now, exp: now + 1000 }, now + 500)).to.equal(false);
  });

  it('rejects malformed lifetimes', () => {
    expect(shouldRenewSession({}, now)).to.equal(false);
    expect(shouldRenewSession({ iat: now, exp: now }, now)).to.equal(false);
  });
});
