/**
 * Local PostgreSQL without Docker or an install, via the embedded-postgres package.
 * Only used for development and tests. In production DATABASE_URL points at a real database.
 */
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface LocalDbOptions {
  port: number;
  database: string;
  /** Data folder. Lives outside the project so OneDrive/Dropbox doesn't sync it. */
  dataDir: string;
  persistent: boolean;
}

export const DEV_DB: LocalDbOptions = {
  port: 5435,
  database: 'auction_ledger',
  dataDir: path.join(os.homedir(), '.auction-ledger', 'pgdata'),
  persistent: true,
};

export function urlFor(opts: Pick<LocalDbOptions, 'port' | 'database'>) {
  return `postgresql://postgres:postgres@localhost:${opts.port}/${opts.database}`;
}

export async function startLocalDb(opts: LocalDbOptions) {
  const pg = new EmbeddedPostgres({
    databaseDir: opts.dataDir,
    user: 'postgres',
    password: 'postgres',
    port: opts.port,
    persistent: opts.persistent,
    onLog: () => {},
    onError: (message) => {
      const text = String(message);
      // embedded-postgres drops an internal connection on shutdown. That is not an error.
      if (/ECONNRESET|Connection terminated unexpectedly/.test(text)) return;
      // Only surface serious PostgreSQL errors, not notices like "database already exists".
      if (/FATAL|PANIC/.test(text)) console.error(text);
    },
  });
  if (!existsSync(path.join(opts.dataDir, 'PG_VERSION'))) await pg.initialise();
  await pg.start();
  try {
    await pg.createDatabase(opts.database);
  } catch {
    // The database already exists.
  }
  return pg;
}
