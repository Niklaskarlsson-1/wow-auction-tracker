/** Waits until the database accepts connections, so the server doesn't start before it. */
import net from 'node:net';

try {
  process.loadEnvFile('.env');
} catch {
  // No .env file; use the environment as is.
}

const url = new URL(process.env.DATABASE_URL ?? 'postgresql://localhost:5435');
const port = Number(url.port || 5432);
const deadline = Date.now() + 60_000;

function tryConnect(): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host: url.hostname, port }, () => {
      socket.end();
      resolve(true);
    });
    socket.on('error', () => resolve(false));
  });
}

while (!(await tryConnect())) {
  if (Date.now() > deadline) {
    console.error(`The database on port ${port} is not responding.`);
    process.exit(1);
  }
  await new Promise((r) => setTimeout(r, 500));
}
