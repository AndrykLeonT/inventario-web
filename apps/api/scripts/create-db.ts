// Creates the inventory database by applying db/00 to db/04 exactly as they are written (HT-02).
//
//   pnpm db:create                 creates the database; if it already exists, stops without touching anything
//   pnpm db:create --recreate      drops it and creates it again (development and tests only)
//   pnpm db:create --if-missing    creates it only if it does not exist; if it does, exits without error and
//                                  recreating it; only the pending db/migraciones/ are applied (used by
//                                  Docker Compose on every start, HT-13 and HT-28)
//
// Variables (in the .env at the repository root; see .env.example):
//   DB_ADMIN_URL  PostgreSQL superuser. Only this script uses it, never the application.
//   DATABASE_URL  The application's app_api account; the database name and the password assigned to
//                 app_api come from here (03_roles.sql leaves it without LOGIN).
//
// The logic lives in scripts/lib/create-database.ts (shared with the tests, HT-22). db/05_pruebas.sql
// is not applied here: the tests run it (`pnpm verify`).
import { DEV_DATABASE, createDatabase, readConnection } from './lib/create-database.ts';
import { migrateDatabase } from './lib/migrate-database.ts';

const { appUrl } = readConnection();
if (decodeURIComponent(appUrl.pathname.slice(1)) !== DEV_DATABASE) {
  throw new Error(
    `The database must be named "${DEV_DATABASE}": that is the name db/00_crear_bd.sql creates.`,
  );
}

const created = await createDatabase({
  name: DEV_DATABASE,
  recreate: process.argv.includes('--recreate'),
  skipIfExists: process.argv.includes('--if-missing'),
  verbose: true,
});
if (created) console.log('Database ready.');
// The database was already there: it may be missing changes (HT-28). A failure keeps the API from starting.
else await migrateDatabase({ name: DEV_DATABASE, verbose: true });
