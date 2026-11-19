import { createApp } from './app';
import { env } from './config/env';
import { prisma } from './config/prisma';

async function main() {
  await prisma.$connect();
  console.log('PostgreSQL connected');
  const app = createApp();
  const server = app.listen(env.PORT, () => console.log(`API listening on http://localhost:${env.PORT}`));

  const shutdown = async () => {
    server.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((e) => {
  console.error('Failed to start server:', e);
  process.exit(1);
});
