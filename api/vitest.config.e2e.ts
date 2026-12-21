// See vitest.config.ts for why this is a plain object.

// Integration tests use a separate database. Real environment variables (and these)
// take precedence over .env, so the app under test never connects to dev data.
const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ?? 'postgres://pulse:pulse@localhost:5433/pulseboard_test';
process.env.DATABASE_URL = testDatabaseUrl;

export default {
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    // Files share one database, so they run one at a time (no schema-sync races).
    fileParallelism: false,
    env: { DATABASE_URL: testDatabaseUrl, DB_SYNC: 'true', DEMO_MODE: 'false' },
  },
};
