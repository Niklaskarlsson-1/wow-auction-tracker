import { execSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import type { TestProject } from 'vitest/node';
import { startLocalDb, urlFor } from '../../scripts/embedded.ts';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

/**
 * Gives the tests an empty, migrated database. Locally a temporary PostgreSQL is
 * started and removed afterwards; in CI TEST_DATABASE_URL is used instead.
 */
export default async function setup(project: TestProject) {
  let url = process.env.TEST_DATABASE_URL;
  let pg: Awaited<ReturnType<typeof startLocalDb>> | undefined;

  if (!url) {
    const opts = {
      port: 5436,
      database: 'auction_ledger_test',
      dataDir: path.join(os.tmpdir(), `auction-ledger-test-${process.pid}`),
      persistent: false,
    };
    pg = await startLocalDb(opts);
    url = urlFor(opts);
  }

  try {
    // The database is new and empty, so running the migrations is enough.
    execSync('npx prisma migrate deploy', { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  } catch (err) {
    await pg?.stop();
    throw err;
  }
  project.provide('databaseUrl', url);

  return async () => {
    await pg?.stop();
  };
}
