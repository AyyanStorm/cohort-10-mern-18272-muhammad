import knex from 'knex';

import env from './env.js';

export const db = knex({
  client: 'mysql2',
  connection: {
    host: env.db.host,
    port: env.db.port,
    database: env.db.name,
    user: env.db.user,
    password: env.db.password,
    charset: 'utf8mb4',
    allowPublicKeyRetrieval: env.db.allowPublicKeyRetrieval,
    // Task dates are calendar dates; keep them as YYYY-MM-DD strings instead
    // of letting mysql2 turn them into local-midnight Date objects.
    dateStrings: ['DATE'],
  },
  pool: {
    min: env.db.pool.min,
    max: env.db.pool.max,
    // The notes search index uses the ngram parser with stopword matching off.
    // MySQL rewrites that index whenever the table is rebuilt (TRUNCATE in the
    // test helpers, a manual ALTER), and the rebuild takes the *session*
    // default — with stopwords on, bigrams like "at"/"on" disappear and words
    // such as "pagination" stop matching. Pinning the setting on every pooled
    // connection keeps rebuilds and searches consistent.
    afterCreate: (connection, done) => {
      connection.query('SET SESSION innodb_ft_enable_stopword = OFF', (error) =>
        done(error, connection),
      );
    },
  },
});

export async function pingDatabase() {
  await db.raw('SELECT 1 AS ok');
}

export async function closeDatabase() {
  await db.destroy();
}
