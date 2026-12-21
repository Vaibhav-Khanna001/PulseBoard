import pg from 'pg';

/**
 * Integration tests run against their own database (pulseboard_test), so they
 * never touch dev data and a running dev server's scheduler cannot interfere.
 * Creates that database on first run; TypeORM's schema sync creates the tables.
 */
export default async function setup(): Promise<void> {
  const url = new URL(process.env.DATABASE_URL ?? '');
  const database = url.pathname.slice(1);
  url.pathname = '/postgres';

  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  try {
    const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [
      database,
    ]);
    if (!rowCount) await client.query(`CREATE DATABASE "${database}"`);
  } finally {
    await client.end();
  }
}
