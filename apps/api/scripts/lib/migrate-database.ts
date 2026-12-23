// Applies the numbered changes of db/migraciones/ that a database does not have yet (HT-28, D-100, D-156).
// Used by `pnpm db:migrate`, by Docker Compose on every start (create-db.ts) and by createDatabase(), so a new
// database and an existing one end up the same.
//
// What was applied is noted in control.migracion, outside "public": Prisma does not see it and no application
// role has access to it.
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { databaseUrl, readConnection } from './connection.ts';

export const MIGRATIONS_DIR = fileURLToPath(
  new URL('../../../../db/migraciones/', import.meta.url),
);

const FILE_NAME = /^(\d{4})_[a-z0-9_]+\.sql$/;

// A file runs inside the runner's transaction: one of these would close it halfway. The BEGIN of a PL/pgSQL
// body has no semicolon, so it does not match.
const OWN_TRANSACTION = /^\s*(BEGIN|START TRANSACTION|COMMIT|ROLLBACK)\s*;/im;

interface Migration {
  name: string;
  number: string;
  sql: string;
  checksum: string;
}

async function readMigrations(dir: string): Promise<Migration[]> {
  const names = (await readdir(dir)).filter((name) => name.toLowerCase().endsWith('.sql')).sort();
  const migrations: Migration[] = [];
  for (const name of names) {
    const number = FILE_NAME.exec(name)?.[1];
    if (!number) {
      throw new Error(`Invalid migration name: "${name}" (expected 0001_descripcion.sql).`);
    }
    if (migrations.at(-1)?.number === number) {
      throw new Error(`Two migrations have the number ${number}.`);
    }
    // Same checksum on Windows and Linux: the line endings do not count.
    const sql = (await readFile(`${dir}/${name}`, 'utf8')).replace(/\r\n/g, '\n');
    if (OWN_TRANSACTION.test(sql)) {
      throw new Error(`${name} must not open or close a transaction: the runner does it.`);
    }
    migrations.push({
      name,
      number,
      sql,
      checksum: createHash('sha256').update(sql).digest('hex'),
    });
  }
  return migrations;
}

/** The migrations that are missing, after checking that the applied ones are still the same. */
function pendingMigrations(files: Migration[], applied: Map<string, string>): Migration[] {
  for (const [name, checksum] of applied) {
    const file = files.find((candidate) => candidate.name === name);
    if (!file) throw new Error(`${name} was applied and is no longer in db/migraciones/.`);
    if (file.checksum !== checksum) {
      throw new Error(`${name} changed after it was applied. Undo the change and add a new file.`);
    }
  }
  const pending = files.filter((file) => !applied.has(file.name));
  const last = [...applied.keys()].sort().at(-1);
  if (last && pending.length > 0 && pending[0].name < last) {
    throw new Error(`${pending[0].name} comes before ${last}, already applied. Renumber it.`);
  }
  return pending;
}

export interface MigrateOptions {
  name: string;
  /** Only the tests change it. */
  dir?: string;
  verbose?: boolean;
}

/**
 * Applies the pending migrations in order, each one in its own transaction, and returns their names. It
 * stops at the first one that fails: that one leaves nothing and the earlier ones stay applied.
 */
export async function migrateDatabase({
  name,
  dir = MIGRATIONS_DIR,
  verbose = false,
}: MigrateOptions): Promise<string[]> {
  const files = await readMigrations(dir);
  const client = new pg.Client({
    connectionString: databaseUrl(readConnection().adminUrl, name),
  });
  await client.connect();
  try {
    // Held until the connection closes: a second run waits and then finds nothing pending.
    await client.query("SELECT pg_advisory_lock(hashtext('inventario_migraciones'))");
    await client.query(`
      CREATE SCHEMA IF NOT EXISTS control;
      CREATE TABLE IF NOT EXISTS control.migracion (
        nombre      text PRIMARY KEY,
        huella      text NOT NULL,
        aplicada_en timestamptz NOT NULL DEFAULT now()
      );`);
    const { rows } = await client.query<{ nombre: string; huella: string }>(
      'SELECT nombre, huella FROM control.migracion',
    );
    const pending = pendingMigrations(files, new Map(rows.map((row) => [row.nombre, row.huella])));

    for (const migration of pending) {
      await client.query('BEGIN');
      try {
        await client.query(migration.sql);
        await client.query('INSERT INTO control.migracion (nombre, huella) VALUES ($1, $2)', [
          migration.name,
          migration.checksum,
        ]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        const detail = error instanceof Error ? error.message : String(error);
        throw new Error(`Migration ${migration.name} failed: ${detail}`, { cause: error });
      }
      if (verbose) console.log(`  ${migration.name} applied`);
    }
    if (verbose && pending.length === 0) console.log('No pending migrations.');
    return pending.map((migration) => migration.name);
  } finally {
    await client.end();
  }
}
