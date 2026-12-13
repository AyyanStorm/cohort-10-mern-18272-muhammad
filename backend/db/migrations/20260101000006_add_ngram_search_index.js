import mysql from 'mysql2/promise';

// The default MySQL full-text parser only indexes whole words, so "pagin" never
// matched "pagination" and the repository had to fall back to a LIKE '%term%'
// scan. The ngram parser indexes every 2-character sequence, which gives
// substring matching straight from the index.
//
// One catch found while testing: ngram bigrams that happen to be English
// stopwords ("at" in "pagination", "on" in "national") are dropped from the
// index, which breaks matching for those words entirely — they returned nothing
// even in NATURAL LANGUAGE mode. The index has to be built with the stopword
// list disabled, and `innodb_ft_enable_stopword` only applies to the session
// that runs the ALTER, so this migration opens its own single connection.

const NGRAM_INDEX = 'ft_notes_ngram';
const LEGACY_INDEX = 'ft_notes_search';

async function indexExists(knex, name) {
  const [rows] = await knex.raw(
    `SELECT COUNT(*) AS count
       FROM information_schema.statistics
      WHERE table_schema = DATABASE()
        AND table_name = 'notes'
        AND index_name = ?`,
    [name],
  );
  return Number(rows[0].count) > 0;
}

async function createNgramIndex(knex) {
  const connection = await mysql.createConnection(knex.client.config.connection);
  try {
    await connection.query('SET SESSION innodb_ft_enable_stopword = OFF');
    await connection.query(
      `ALTER TABLE notes ADD FULLTEXT INDEX ${NGRAM_INDEX} (title, content) WITH PARSER ngram`,
    );
  } finally {
    await connection.end();
  }
}

export async function up(knex) {
  if (await indexExists(knex, LEGACY_INDEX)) {
    await knex.raw(`ALTER TABLE notes DROP INDEX ${LEGACY_INDEX}`);
  }

  if (!(await indexExists(knex, NGRAM_INDEX))) {
    await createNgramIndex(knex);
  }
}

export async function down(knex) {
  if (await indexExists(knex, NGRAM_INDEX)) {
    await knex.raw(`ALTER TABLE notes DROP INDEX ${NGRAM_INDEX}`);
  }

  if (!(await indexExists(knex, LEGACY_INDEX))) {
    await knex.raw(`CREATE FULLTEXT INDEX ${LEGACY_INDEX} ON notes (title, content)`);
  }
}
