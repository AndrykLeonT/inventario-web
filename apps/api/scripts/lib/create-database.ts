// Logic to create the inventory database with db/00 to db/04 (HT-02) and to test it with db/05 (HT-22).
// Used by `pnpm db:create` (scripts/create-db.ts) and by the test setup (test/globalSetup.ts).
//
// The .sql files are read and sent unchanged: what gets created is exactly what is in db/.
// Only two exceptions, both in memory and checked (the files are not edited):
//   * A database with another name (the test one): db/00 hardcodes "inventario" in CREATE DATABASE and
//     ALTER DATABASE; it is replaced by the requested name and, if db/00 stops having exactly that
//     shape, it stops with an error.
//   * db/05 has an \echo (a psql command the driver does not understand); lines starting with "\" are removed.
// Each file travels in a single query, so an error at any point stops the process
// (equivalent to psql's ON_ERROR_STOP).
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

export const DEV_DATABASE = 'inventario';
export const TEST_DATABASE = 'inventario_pruebas';

const repoRoot = new URL('../../../../', import.meta.url);

export interface Connection {
  /** PostgreSQL superuser: only to create the database and to run db/05. */
  adminUrl: URL;
  /** The application's app_api account (with the password that gets assigned to it). */
  appUrl: URL;
  appPassword: string;
}

function requireUrl(name: string): URL {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing variable ${name} (check the .env at the repository root; see .env.example).`,
    );
  }
  return new URL(value);
}

/** Reads the .env at the repository root (if it exists) and validates the two connection URLs. */
export function readConnection(): Connection {
  const envFile = fileURLToPath(new URL('.env', repoRoot));
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  const adminUrl = requireUrl('DB_ADMIN_URL');
  const appUrl = requireUrl('DATABASE_URL');
  const appPassword = decodeURIComponent(appUrl.password);

  if (decodeURIComponent(appUrl.username) !== 'app_api') {
    throw new Error('DATABASE_URL must use the app_api account.');
  }
  if (appPassword === '' || appPassword === 'cambiar') {
    throw new Error(
      'Set a real password for app_api in DATABASE_URL (it cannot be empty or "cambiar").',
    );
  }
  if (adminUrl.hostname !== appUrl.hostname || adminUrl.port !== appUrl.port) {
    throw new Error('DB_ADMIN_URL and DATABASE_URL must point to the same server.');
  }
  return { adminUrl, appUrl, appPassword };
}

/** URL for the same server and account, but pointing to another database. */
export function databaseUrl(url: URL, database: string): string {
  const copy = new URL(url);
  copy.pathname = `/${database}`;
  return copy.toString();
}

function requireValidName(name: string): void {
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(name)) {
    throw new Error(`Invalid database name: "${name}" (lowercase letters, digits and underscore).`);
  }
}

async function readSql(file: string): Promise<string> {
  return readFile(new URL(`db/${file}`, repoRoot), 'utf8');
}

// Splits a file into statements (removes -- comments and cuts at every ;). It is only safe if the file has
// no ; or -- inside quoted text; db/00_crear_bd.sql meets that and is the only one that uses it.
function statements(sql: string): string[] {
  return sql
    .replace(/--.*$/gm, '')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s !== '');
}

// db/00 hardcodes the name "inventario". For another database it is changed only in CREATE/ALTER DATABASE.
function withName(statement: string, name: string): string {
  if (name === DEV_DATABASE) return statement;
  const changed = statement.replace(
    /^(CREATE DATABASE|ALTER DATABASE)(\s+)inventario\b/,
    `$1$2${pg.escapeIdentifier(name)}`,
  );
  if (changed === statement) {
    throw new Error(
      'db/00_crear_bd.sql no longer has the expected shape (CREATE/ALTER DATABASE inventario); ' +
        'a database with a different name cannot be created.',
    );
  }
  return changed;
}

export interface CreateDatabaseOptions {
  /** Database name: "inventario" (development) or the test one. */
  name: string;
  /** If it already exists: false = stop without touching anything; true = drop it and create it again. */
  recreate: boolean;
  /** Prints progress to the console (the script turns it on; the tests do not). */
  verbose?: boolean;
  /** If it already exists, do nothing and do not fail (used by Docker Compose on every start). Overrides `recreate`. */
  skipIfExists?: boolean;
}

/**
 * Creates the database by applying db/00 to db/04, enables app_api's login and checks the connection.
 * Returns false if it did nothing because the database already existed and `skipIfExists` was requested.
 */
export async function createDatabase({
  name,
  recreate,
  verbose = false,
  skipIfExists = false,
}: CreateDatabaseOptions): Promise<boolean> {
  requireValidName(name);
  const { adminUrl, appUrl, appPassword } = readConnection();
  const say = (text: string) => {
    if (verbose) console.log(text);
  };
  const write = (text: string) => {
    if (verbose) process.stdout.write(text);
  };

  // perStatement: CREATE DATABASE cannot run inside a transaction block, and several statements in a
  // single query form an implicit one. The other files travel whole (an error stops everything).
  async function runFile(client: pg.Client, file: string, perStatement = false) {
    write(`  ${file} ... `);
    const sql = await readSql(file);
    if (perStatement) {
      for (const statement of statements(sql)) await client.query(withName(statement, name));
    } else {
      await client.query(sql);
    }
    say('done');
  }

  say(`Server: ${adminUrl.hostname}:${adminUrl.port}`);

  // 1. db/00 runs against the "postgres" database (CREATE DATABASE cannot run inside another
  // database or inside a transaction).
  const admin = new pg.Client({ connectionString: databaseUrl(adminUrl, 'postgres') });
  await admin.connect();
  try {
    const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (exists.rowCount) {
      if (skipIfExists) {
        say(`Database "${name}" already exists; nothing to do.`);
        return false;
      }
      if (!recreate) {
        throw new Error(
          `Database "${name}" already exists. Nothing was touched; use --recreate only if you want to drop it and start over.`,
        );
      }
      say(`Dropping database "${name}" (--recreate) ...`);
      await admin.query(`DROP DATABASE ${pg.escapeIdentifier(name)} WITH (FORCE)`);
    }
    say('Applying db/ ...');
    await runFile(admin, '00_crear_bd.sql', true);
  } finally {
    await admin.end();
  }

  // 2. db/01 to db/04 run inside the new database, as superuser (they create tables, roles and grants).
  const database = new pg.Client({ connectionString: databaseUrl(adminUrl, name) });
  await database.connect();
  try {
    for (const file of ['01_esquema.sql', '02_triggers.sql', '03_roles.sql', '04_semilla.sql']) {
      await runFile(database, file);
    }

    // 3. 03_roles.sql leaves app_api without LOGIN; here it is enabled with this environment's password.
    // The password is not stored in the repository. DDL accepts no parameters: format(%L) escapes it on the server.
    const statement = await database.query<{ sql: string }>('SELECT format($1, $2::text) AS sql', [
      'ALTER ROLE app_api LOGIN PASSWORD %L',
      appPassword,
    ]);
    await database.query(statement.rows[0].sql);
    say('  app_api: LOGIN enabled with the password from DATABASE_URL');
  } finally {
    await database.end();
  }

  // 4. Final check with the application account: it connects and can only assume a role.
  const app = new pg.Client({ connectionString: databaseUrl(appUrl, name) });
  await app.connect();
  try {
    const rejected = await app.query('SELECT 1 FROM usuario LIMIT 1').then(
      () => false,
      () => true,
    );
    if (!rejected)
      throw new Error('app_api could read "usuario" without assuming a role: violates D-97.');
    await app.query('BEGIN');
    await app.query('SET LOCAL ROLE rol_login');
    const { rows } = await app.query<{ session_user: string; current_user: string }>(
      'SELECT session_user, current_user',
    );
    await app.query('ROLLBACK');
    say(
      `Check: connected as ${rows[0].session_user}, no privileges of its own; assumes ${rows[0].current_user}.`,
    );
  } finally {
    await app.end();
  }
  return true;
}

/**
 * Runs db/05_pruebas.sql against the given database (as superuser). The file runs inside a transaction
 * that ends in ROLLBACK: it leaves no data. If a test fails, it throws an error with its message
 * ("PRUEBA FALLIDA: ..."). It returns normally only if all of them passed.
 */
export async function runSqlTests(name: string): Promise<void> {
  requireValidName(name);
  const { adminUrl } = readConnection();
  const sql = (await readSql('05_pruebas.sql'))
    .split('\n')
    .filter((line) => !line.startsWith('\\'))
    .join('\n');
  const client = new pg.Client({ connectionString: databaseUrl(adminUrl, name) });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}
