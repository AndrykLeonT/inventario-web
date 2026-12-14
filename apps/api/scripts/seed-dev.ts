// Loads fictitious data into the DEVELOPMENT database so the screens have something to show (HT-15, D-101).
//
//   pnpm db:seed      loads scripts/seed-dev.sql into "inventario"; if it already has inventory data, it
//                     stops without touching anything (to start over: pnpm db:create --recreate)
//
// Only for development: it refuses to run with NODE_ENV=production and only touches the database named
// "inventario". The data is fictitious (names say "Demo", IPs are the ranges reserved for documentation);
// at the end of the project the database is emptied and the real data is imported (H9).
// The users it creates have no valid password: signing in with them arrives with HT-04 and HT-18.
//
// Variables (in the .env at the repository root; see .env.example):
//   DB_ADMIN_URL  PostgreSQL superuser (the seed acts as several users, which no application role may do).
//   DATABASE_URL  Only to read the database name and to refuse anything but "inventario".
import { DEV_DATABASE, databaseUrl, readConnection } from './lib/create-database.ts';
import { countRows, seedDev } from './lib/seed-dev.ts';

if (process.env.NODE_ENV === 'production') {
  throw new Error('The development seed does not run with NODE_ENV=production.');
}
const { adminUrl, appUrl } = readConnection();
if (decodeURIComponent(appUrl.pathname.slice(1)) !== DEV_DATABASE) {
  throw new Error(`The seed only loads into the "${DEV_DATABASE}" database.`);
}

const url = databaseUrl(adminUrl, DEV_DATABASE);
console.log(`Loading the development seed into "${DEV_DATABASE}" ...`);
await seedDev(url);
console.log('Done. Rows per table:');
console.table(await countRows(url));
console.log('The users have no valid password yet (HT-04, HT-18).');
