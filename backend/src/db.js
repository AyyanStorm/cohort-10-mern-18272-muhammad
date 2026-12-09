import mysql from 'mysql2/promise';

const {
  DB_HOST = 'db',
  DB_PORT = '3306',
  DB_NAME = 'appdb',
  DB_USER = 'appuser',
  DB_PASSWORD = 'apppass',
  DB_CONNECTION_LIMIT = '10',
  // The Compose network is private and the demo DB uses caching_sha2_password
  // without TLS, so allow mysql2 to fetch the server's RSA public key.
  DB_ALLOW_PUBLIC_KEY_RETRIEVAL = 'true',
} = process.env;

export const pool = mysql.createPool({
  host: DB_HOST,
  port: Number(DB_PORT),
  database: DB_NAME,
  user: DB_USER,
  password: DB_PASSWORD,
  allowPublicKeyRetrieval: DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true',
  waitForConnections: true,
  connectionLimit: Number(DB_CONNECTION_LIMIT),
  queueLimit: 0,
  enableKeepAlive: true,
});

/**
 * Poll MySQL until it accepts connections. Compose healthchecks usually cover
 * this, but the retry makes `docker compose up` resilient on slow first boots.
 */
export async function waitForDatabase({ attempts = 15, delayMs = 2000 } = {}) {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const connection = await pool.getConnection();
      await connection.ping();
      connection.release();
      return;
    } catch (error) {
      if (attempt === attempts) throw error;
      console.warn(
        `[db] not ready (attempt ${attempt}/${attempts}): ${error.code || error.message}`,
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

export async function closePool() {
  await pool.end();
}
