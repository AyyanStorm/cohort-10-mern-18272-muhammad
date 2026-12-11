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
  },
  pool: { min: env.db.pool.min, max: env.db.pool.max },
});

export async function pingDatabase() {
  await db.raw('SELECT 1 AS ok');
}

export async function closeDatabase() {
  await db.destroy();
}
