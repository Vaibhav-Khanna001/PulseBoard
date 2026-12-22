import pg from 'pg';

/**
 * Integration tests run against their own database (pulseboard_test), so they
 * never touch dev data and a running dev server's scheduler cannot interfere.
 * The database is recreated on every run, so the migrations are tested from scratch.
 */
export default async function setup(): Promise<void> {
  const url = new URL(process.env.DATABASE_URL ?? '');
  const database = url.pathname.slice(1);
  url.pathname = '/postgres';

  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  try {
    await client.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
    await client.query(`CREATE DATABASE "${database}"`);
  } finally {
    await client.end();
  }
}
