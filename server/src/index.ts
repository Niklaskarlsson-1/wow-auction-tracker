import { PrismaClient } from '@prisma/client';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.ts';
import { hasBlizzardCredentials } from './ingest/source.ts';

try {
  process.loadEnvFile('.env');
} catch {
  // No .env file. In production settings come from environment variables.
}

const production = process.env.NODE_ENV === 'production';
const prisma = new PrismaClient();
const here = path.dirname(fileURLToPath(import.meta.url));

const app = createApp({
  prisma,
  oauth: hasBlizzardCredentials()
    ? {
        clientId: process.env.BLIZZARD_CLIENT_ID!,
        clientSecret: process.env.BLIZZARD_CLIENT_SECRET!,
        // Render sets RENDER_EXTERNAL_URL to the service's public address, so APP_URL is optional there.
        appUrl: (process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:5173').replace(/\/$/, ''),
      }
    : null,
  secureCookies: production,
  clientDist: path.resolve(here, '../../client/dist'),
});

// In development the API always runs on 3001, where Vite forwards requests.
// In production the host decides the port through PORT.
const port = process.argv.includes('--dev') ? 3001 : Number(process.env.PORT ?? 3001);
const server = app.listen(port, () => console.log(`Server running at http://localhost:${port}`));

async function shutdown() {
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
