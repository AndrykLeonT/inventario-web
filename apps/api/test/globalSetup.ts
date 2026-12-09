// Runs once before all the tests (HT-22):
//   1. Recreates the isolated "inventario_pruebas" database with db/00 to db/04 (it never touches the
//      development one).
//   2. Runs db/05_pruebas.sql; if a database rule fails, no test runs and you can see which one it was.
import { TEST_DATABASE, createDatabase, runSqlTests } from '../scripts/lib/create-database.ts';

export default async function setup(): Promise<void> {
  try {
    await createDatabase({ name: TEST_DATABASE, recreate: true });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Could not prepare the test database "${TEST_DATABASE}". The tests need PostgreSQL 16 running and ` +
        `the .env at the repository root with DB_ADMIN_URL and DATABASE_URL (see .env.example). Detail: ${detail}`,
      { cause: error },
    );
  }

  try {
    await runSqlTests(TEST_DATABASE);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`db/05_pruebas.sql failed: ${detail}`, { cause: error });
  }
}
