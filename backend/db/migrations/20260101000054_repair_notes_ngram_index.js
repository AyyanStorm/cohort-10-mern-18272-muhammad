import mysql from 'mysql2/promise';

// Migration 6 creates the ngram index with stopwords disabled, but later
// migrations ALTER the notes table (adding columns, indexes, etc.), and MySQL
// rebuilds the FULLTEXT index using the *server/session* default during those
// rebuilds. On a freshly migrated database the ngram index can therefore end up
// with stopword filtering back on, which makes terms like "pagination" miss
// because "at"/"on" bigrams are dropped. Rebuild the index once at the end of
// the migration chain on a dedicated connection with the flag disabled.
const NGRAM_INDEX = 'ft_notes_ngram';

export async function up(knex) {
  const connection = await mysql.createConnection(knex.client.config.connection);
  try {
    await connection.query('SET SESSION innodb_ft_enable_stopword = OFF');
    const [rows] = await connection.query(
      'SHOW INDEX FROM notes WHERE Key_name = ?',
      [NGRAM_INDEX],
    );
    if (rows.length) {
      await connection.query(`ALTER TABLE notes DROP INDEX ${NGRAM_INDEX}`);
    }
    await connection.query(
      `ALTER TABLE notes ADD FULLTEXT INDEX ${NGRAM_INDEX} (title, content) WITH PARSER ngram`,
    );
  } finally {
    await connection.end();
  }
}

export async function down() {
  // The index itself is owned by 20260101000006_add_ngram_search_index.js.
  return Promise.resolve();
}
