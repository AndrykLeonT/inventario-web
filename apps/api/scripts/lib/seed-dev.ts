// Loads the fictitious development data (HT-15, D-101) from scripts/seed-dev.sql into an existing database.
// Used by `pnpm db:seed` (scripts/seed-dev.ts) and by the test that keeps the seed valid (test/seed-dev.spec.ts).
//
// It connects as superuser: the file runs with every trigger enabled and acts as the users it creates (the
// database fixes creado_por_id and the history from app.usuario_id), which no application role could do.
// It does not choose the database: whoever calls it passes the URL, and the command only passes the
// development one.
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const SEED_SQL = new URL('../seed-dev.sql', import.meta.url);

/** The tables that the summary counts, in the order they are printed. */
export const SEED_TABLES = [
  'usuario',
  'dependencia',
  'area',
  'forti',
  'red',
  'vlan',
  'ip',
  'host_fisico',
  'servidor_virtual',
  'proyecto',
  'servicio',
  'servicio_relacion',
  'respaldo_base_datos',
  'solicitud',
  'elemento_solicitado',
  'historial_solicitud',
  'historial_cambios',
] as const;

/** How many rows each table has (deleted ones included). */
export async function countRows(
  url: string,
): Promise<Record<(typeof SEED_TABLES)[number], number>> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const counts: Record<string, number> = {};
    for (const table of SEED_TABLES) {
      const { rows } = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM ${pg.escapeIdentifier(table)}`,
      );
      counts[table] = rows[0].n;
    }
    return counts as Record<(typeof SEED_TABLES)[number], number>;
  } finally {
    await client.end();
  }
}

/**
 * Runs the seed in a single transaction. If the database already has inventory data it stops before
 * writing anything: the database forbids physical deletes, so the way to start over is `pnpm db:create --recreate`.
 */
export async function seedDev(url: string): Promise<void> {
  const sql = await readFile(SEED_SQL, 'utf8');
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query<{ rows: number }>(
      `SELECT (SELECT count(*) FROM proyecto) + (SELECT count(*) FROM solicitud) + (SELECT count(*) FROM red)
            + (SELECT count(*) FROM dependencia) + (SELECT count(*) FROM forti)
            + greatest((SELECT count(*) FROM usuario) - 1, 0) AS rows`,
    );
    if (Number(rows[0].rows) > 0) {
      throw new Error(
        'The database already has inventory data: the development seed only loads into a freshly created ' +
          'database. Use `pnpm db:create --recreate` to start over.',
      );
    }
    await client.query(sql); // the file has its own BEGIN and COMMIT
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}
