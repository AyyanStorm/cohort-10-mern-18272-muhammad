require('dotenv').config();

const connection = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME || 'notes_app',
  user: process.env.DB_USER || 'notes_user',
  password: process.env.DB_PASSWORD || 'notes_pass',
  charset: 'utf8mb4',
  // MySQL 8.4 uses caching_sha2_password; mysql2 needs this to fetch the RSA
  // key over a non-TLS socket (keep it off for production, use TLS there).
  allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL
    ? process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true'
    : process.env.NODE_ENV !== 'production',
};

const shared = {
  client: 'mysql2',
  connection,
  pool: {
    min: Number(process.env.DB_POOL_MIN || 2),
    max: Number(process.env.DB_POOL_MAX || 10),
  },
  migrations: { directory: './db/migrations', tableName: 'knex_migrations' },
};

module.exports = { development: shared, test: shared, production: shared };
