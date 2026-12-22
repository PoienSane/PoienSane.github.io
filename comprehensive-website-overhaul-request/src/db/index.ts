import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required for server-side database access.');

let parsedUrl: URL;
try { parsedUrl = new URL(databaseUrl); }
catch { throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL.'); }
if (parsedUrl.protocol !== 'postgres:' && parsedUrl.protocol !== 'postgresql:') {
  throw new Error('DATABASE_URL must use the postgres or postgresql protocol.');
}

const globalForDb = globalThis as typeof globalThis & { __poienPostgresPool?: Pool };
export const pool = globalForDb.__poienPostgresPool ?? new Pool({
  connectionString: databaseUrl,
  max: 5,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  keepAlive: true,
});
globalForDb.__poienPostgresPool = pool;
pool.on('error', (error) => console.error('PostgreSQL idle client error:', error.message));

export const db = drizzle(pool);
