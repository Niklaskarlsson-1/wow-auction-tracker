/**
 * Fetches the auction house once. Run every hour by a scheduled GitHub Action in
 * production, or by hand with "npm run ingest".
 */
import { PrismaClient } from '@prisma/client';
import { ingest } from './pipeline.ts';
import { sourceFromEnv } from './source.ts';

try {
  process.loadEnvFile('.env');
} catch {
  // No .env file; settings come from the environment.
}

const prisma = new PrismaClient();
const source = sourceFromEnv();
const started = Date.now();

try {
  const result = await ingest(prisma, source, { log: console.log });
  console.log(
    result.skipped
      ? 'Nothing new since the last run.'
      : `Done in ${((Date.now() - started) / 1000).toFixed(1)} s. Alerts fired: ${result.notifications}.`
  );
} catch (err) {
  console.error('Ingest failed:', err);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
