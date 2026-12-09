require('dotenv').config();

const connection = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME || 'notes_app',
  user: process.env.DB_USER || 'notes_user',
  password: process.env.DB_PASSWORD || 'notes_pass',
  charset: 'utf8mb4',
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
