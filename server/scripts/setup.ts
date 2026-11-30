/**
 * Prepares the project: creates .env, starts the local database temporarily,
 * runs the migrations and fills the database with demo market history.
 */
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import net from 'node:net';
import { DEV_DB, startLocalDb } from './embedded.ts';

if (!existsSync('.env')) copyFileSync('.env.example', '.env');

function isRunning(port: number) {
  return new Promise<boolean>((resolve) => {
    const s = net.connect({ host: 'localhost', port }, () => {
      s.end();
      resolve(true);
    });
    s.on('error', () => resolve(false));
  });
}

const pg = (await isRunning(DEV_DB.port)) ? null : await startLocalDb(DEV_DB);
try {
  const run = (cmd: string) => execSync(cmd, { stdio: 'inherit' });
  run('npx prisma migrate deploy');
  run('npx prisma generate');
  run('npx tsx prisma/seed.ts');
} finally {
  await pg?.stop();
}
