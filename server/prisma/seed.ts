/**
 * Fills an empty database with 30 days of demo market history, so charts have data
 * from the start. Does nothing if snapshots already exist or if real Blizzard
 * credentials are configured (then history builds up from real hourly fetches).
 */
import { PrismaClient } from '@prisma/client';
import { DemoSource } from '../src/ingest/demo.ts';
import { ingest } from '../src/ingest/pipeline.ts';
import { hasBlizzardCredentials } from '../src/ingest/source.ts';

try {
  process.loadEnvFile('.env');
} catch {
  // Use the environment as is.
}

export async function seedDemoHistory(prisma: PrismaClient, now = new Date(), days = 30) {
  if ((await prisma.snapshot.count()) > 0) return 0;
  const source = new DemoSource(() => now);
  const hour = 3_600_000;
  const end = Math.floor(now.getTime() / hour) * hour;
  let stored = 0;
  for (let t = end - days * 24 * hour; t <= end; t += hour) {
    await ingest(prisma, source, { snapshot: source.snapshotAt(new Date(t)) });
    stored++;
  }
  return stored;
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('prisma/seed.ts')) {
  if (hasBlizzardCredentials()) {
    console.log('Blizzard credentials found: skipping demo data. Run "npm run ingest" to fetch real prices.');
  } else {
    const prisma = new PrismaClient();
    const started = Date.now();
    seedDemoHistory(prisma)
      .then((n) => console.log(n ? `Stored ${n} hours of demo market history in ${((Date.now() - started) / 1000).toFixed(0)} s.` : 'Market data already exists.'))
      .finally(() => prisma.$disconnect());
  }
}
