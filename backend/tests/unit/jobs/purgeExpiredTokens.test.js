import { expect } from 'chai';
import sinon from 'sinon';

import { logger } from '../../../src/config/logger.js';
import {
  PURGE_BATCH_SIZE,
  PURGE_LOCK_NAME,
  purgeExpiredTokens,
} from '../../../src/jobs/purgeExpiredTokens.js';

/**
 * Build a fake transaction whose raw() answers the lock statements and replays
 * scripted affectedRows for each table's DELETE batches.
 */
function fakeTransaction({ acquired = 1, revoked = [], reset = [], failResetOnCall = null } = {}) {
  const queries = [];
  let revokedIndex = 0;
  let resetIndex = 0;

  const trx = {
    raw: async (sql, bindings) => {
      queries.push({ sql, bindings });

      if (/^SELECT GET_LOCK/.test(sql)) return [[{ acquired }]];
      if (/^SELECT RELEASE_LOCK/.test(sql)) return [[{ released: 1 }]];

      if (sql.startsWith('DELETE FROM revoked_tokens')) {
        const affectedRows = revoked[Math.min(revokedIndex, revoked.length - 1)] ?? 0;
        revokedIndex += 1;
        return [{ affectedRows }];
      }

      if (sql.startsWith('DELETE FROM password_reset_tokens')) {
        resetIndex += 1;
        if (failResetOnCall === resetIndex) throw new Error('deadlock found');
        const affectedRows = reset[Math.min(resetIndex - 1, reset.length - 1)] ?? 0;
        return [{ affectedRows }];
      }

      throw new Error(`unexpected query: ${sql}`);
    },
  };

  return {
    queries,
    transaction: async (callback) => callback(trx),
  };
}

describe('purgeExpiredTokens', function () {
  afterEach(function () {
    sinon.restore();
  });

  it('deletes in batches of 1000 and stops when a batch returns zero rows', async function () {
    const fake = fakeTransaction({
      revoked: [1000, 1000, 0],
      reset: [1000, 0],
    });
    const info = sinon.spy(logger, 'info');

    const result = await purgeExpiredTokens({ transaction: fake.transaction });

    expect(result).to.deep.equal({
      skipped: false,
      revokedTokensDeleted: 2000,
      resetTokensDeleted: 1000,
    });

    const revokedDeletes = fake.queries.filter((q) => q.sql.startsWith('DELETE FROM revoked_tokens'));
    const resetDeletes = fake.queries.filter((q) =>
      q.sql.startsWith('DELETE FROM password_reset_tokens'),
    );

    // Three revoked batches (1000 + 1000 + 0) and two reset batches (1000 + 0):
    // each loop makes one extra call that returns zero and stops.
    expect(revokedDeletes).to.have.length(3);
    expect(resetDeletes).to.have.length(2);

    for (const query of revokedDeletes) {
      expect(query.sql).to.equal(
        'DELETE FROM revoked_tokens WHERE expires_at < NOW() ORDER BY id LIMIT ?',
      );
      expect(query.bindings).to.deep.equal([PURGE_BATCH_SIZE]);
    }
    for (const query of resetDeletes) {
      expect(query.sql).to.equal(
        'DELETE FROM password_reset_tokens WHERE (expires_at < NOW() OR used_at IS NOT NULL) ORDER BY id LIMIT ?',
      );
      expect(query.bindings).to.deep.equal([PURGE_BATCH_SIZE]);
    }

    expect(
      fake.queries.some((q) => q.sql.startsWith('SELECT GET_LOCK') && q.bindings[0] === PURGE_LOCK_NAME),
    ).to.equal(true);
    expect(fake.queries.some((q) => q.sql.startsWith('SELECT RELEASE_LOCK'))).to.equal(true);

    expect(info.calledOnce).to.equal(true);
    expect(info.firstCall.args[0]).to.include({
      revokedTokensDeleted: 2000,
      resetTokensDeleted: 1000,
    });
  });

  it('honours a custom batch size', async function () {
    const fake = fakeTransaction({ revoked: [5, 2, 0], reset: [0] });

    const result = await purgeExpiredTokens({ batchSize: 5, transaction: fake.transaction });

    expect(result.revokedTokensDeleted).to.equal(7);
    const revokedDeletes = fake.queries.filter((q) => q.sql.startsWith('DELETE FROM revoked_tokens'));
    expect(revokedDeletes).to.have.length(3);
    expect(revokedDeletes.every((q) => q.bindings[0] === 5)).to.equal(true);
  });

  it('skips the purge when another instance holds the lock', async function () {
    const fake = fakeTransaction({ acquired: 0, revoked: [1000], reset: [1000] });
    const info = sinon.spy(logger, 'info');

    const result = await purgeExpiredTokens({ transaction: fake.transaction });

    expect(result).to.deep.equal({
      skipped: true,
      revokedTokensDeleted: 0,
      resetTokensDeleted: 0,
    });
    expect(fake.queries.filter((q) => q.sql.startsWith('DELETE'))).to.have.length(0);
    expect(fake.queries.some((q) => q.sql.startsWith('SELECT RELEASE_LOCK'))).to.equal(false);
    expect(info.called).to.equal(false);
  });

  it('releases the lock and rethrows when a batch fails', async function () {
    const fake = fakeTransaction({ revoked: [1000, 0], reset: [1000, 0], failResetOnCall: 1 });

    let error;
    try {
      await purgeExpiredTokens({ transaction: fake.transaction });
    } catch (caught) {
      error = caught;
    }

    expect(error).to.be.an('error').with.property('message', 'deadlock found');
    expect(fake.queries.some((q) => q.sql.startsWith('SELECT RELEASE_LOCK'))).to.equal(true);
  });
});
