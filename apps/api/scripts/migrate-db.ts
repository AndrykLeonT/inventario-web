// Applies the pending changes of db/migraciones/ to the database of DATABASE_URL (HT-28). It deletes no data.
//
//   pnpm db:migrate
//
// On the server, with Docker Compose: docker compose run --rm db-init node scripts/migrate-db.ts
import { readConnection } from './lib/connection.ts';
import { migrateDatabase } from './lib/migrate-database.ts';

const { appUrl } = readConnection();
await migrateDatabase({ name: decodeURIComponent(appUrl.pathname.slice(1)), verbose: true });
