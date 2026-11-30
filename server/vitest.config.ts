import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    restoreMocks: true,
    // Startar en egen PostgreSQL för testerna (eller använder TEST_DATABASE_URL i CI).
    globalSetup: ['./src/test/global-setup.ts'],
    // Testfilerna delar databas, så de körs efter varandra.
    fileParallelism: false,
    hookTimeout: 120_000,
    testTimeout: 20_000,
  },
});
