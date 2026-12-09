// Updates prisma/schema.prisma from the development database and regenerates the Prisma client (HT-16, D-98).
//
//   pnpm db:pull
//
// Run it after changing db/ and recreating the database (pnpm db:create --recreate). It connects as the
// superuser (DB_ADMIN_URL), because app_api cannot see the tables (see scripts/lib/prisma-cli.ts).
import { DEV_DATABASE, databaseUrl, readConnection } from './lib/create-database.ts';
import { runPrisma } from './lib/prisma-cli.ts';

const { adminUrl } = readConnection();
const url = databaseUrl(adminUrl, DEV_DATABASE);

for (const args of [['db', 'pull'], ['generate']]) {
  const { status } = runPrisma(args, url);
  if (status !== 0) {
    console.error(`prisma ${args.join(' ')} failed with exit code ${status}.`);
    process.exit(status);
  }
}
console.log('prisma/schema.prisma updated and Prisma client regenerated.');
