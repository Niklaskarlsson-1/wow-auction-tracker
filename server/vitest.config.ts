import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    restoreMocks: true,
    // Starts its own PostgreSQL for the tests (or uses TEST_DATABASE_URL in CI).
    globalSetup: ['./src/test/global-setup.ts'],
    // The test files share a database, so they run one after another.
    fileParallelism: false,
    hookTimeout: 120_000,
    testTimeout: 20_000,
  },
});
