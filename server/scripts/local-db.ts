/** Starts the local database and keeps it running until the process exits. */
import { DEV_DB, startLocalDb, urlFor } from './embedded.ts';

const pg = await startLocalDb(DEV_DB);
console.log(`PostgreSQL running at ${urlFor(DEV_DB)}`);

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await pg.stop().catch(() => {});
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
// Keep the process alive.
setInterval(() => {}, 1 << 30);
