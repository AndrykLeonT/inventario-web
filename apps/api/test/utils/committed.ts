// Tests with REAL concurrent transactions (HT-19, HT-20): they need data that is committed, so that two
// connections see it, and that is what the rest of the suite avoids (every test ends in ROLLBACK).
// The test database is recreated on every run (test/globalSetup.ts), so whatever stays after a crash is gone
// at the next one; this file also removes what each spec creates, so that the other specs find the
// database as they expect (the administrator alone, no extra solicitudes, the folio counter where it was).
//
// Removing needs the superuser: nothing is ever deleted by the application (tg_no_borrar, D-76, D-87) and no
// role can touch historial_cambios. It only ever connects to the test database.
import pg from 'pg';
import { TEST_DATABASE, databaseUrl, readConnection } from '../../scripts/lib/create-database.ts';
import { createSolicitudFixture, type SolicitudFixture } from './solicitud-fixture.ts';
import { database } from './transaction.ts';

/** What a spec has committed and must remove. */
export interface Committed {
  usuarioIds?: number[];
  solicitudIds?: number[];
  tarjetaIds?: number[];
}

const created: Required<Committed> = { usuarioIds: [], solicitudIds: [], tarjetaIds: [] };
/** folio_contador before the first committed data (year → last number); null until it is read. */
let folioCounter: Map<number, number> | null = null;

const adminClient = () =>
  new pg.Client({ connectionString: databaseUrl(readConnection().adminUrl, TEST_DATABASE) });

/** Reads folio_contador once, before the spec commits anything that takes a folio. */
async function rememberFolioCounter(): Promise<void> {
  if (folioCounter) return;
  const client = adminClient();
  await client.connect();
  try {
    const { rows } = await client.query<{ anio: number; ultimo: number }>(
      'SELECT anio, ultimo FROM folio_contador',
    );
    folioCounter = new Map(rows.map((row) => [row.anio, row.ultimo]));
  } finally {
    await client.end();
  }
}

/**
 * Call it in `beforeAll` of a spec that commits solicitudes by its own means, and `trackCommitted` after
 * each commit, so `removeCommitted` knows what to remove. (`createCommittedFixture` does both.)
 */
export const beginCommitted = rememberFolioCounter;

/** Remembers ids that a spec committed, to be removed by `removeCommitted`. */
export function trackCommitted(committed: Committed): void {
  created.usuarioIds.push(...(committed.usuarioIds ?? []));
  created.solicitudIds.push(...(committed.solicitudIds ?? []));
  created.tarjetaIds.push(...(committed.tarjetaIds ?? []));
}

/** Creates the fixture of solicitud-fixture.ts in a transaction that commits, and remembers it to remove it. */
export async function createCommittedFixture(): Promise<SolicitudFixture> {
  await rememberFolioCounter();
  const suffix = `_${Math.random().toString(36).slice(2, 8)}`;
  const fixture = await database.run({ rol: 'rol_administrador', usuarioId: 1 }, (tx) =>
    createSolicitudFixture(tx, suffix),
  );
  trackCommitted(fixture);
  return fixture;
}

/** Removes everything that was committed and tracked, the history rows it left and the folios it used. */
export async function removeCommitted(): Promise<void> {
  const usuarios = created.usuarioIds.splice(0);
  const solicitudes = created.solicitudIds.splice(0);
  const tarjetas = created.tarjetaIds.splice(0);
  const counter = folioCounter;
  folioCounter = null;
  if (usuarios.length + solicitudes.length + tarjetas.length === 0 && !counter) return;

  const client = adminClient();
  await client.connect();
  try {
    await client.query('BEGIN');
    // replica: the triggers that forbid DELETE (and the history that is append-only) do not fire. Only the
    // superuser may set it. The order still respects the foreign keys.
    await client.query('SET LOCAL session_replication_role = replica');
    await client.query(
      `DELETE FROM historial_cambios
        WHERE (tabla = 'solicitud' AND registro_id = ANY($1))
           OR (tabla = 'elemento_solicitado' AND registro_id = ANY($2))
           OR (tabla = 'usuario' AND registro_id = ANY($3))`,
      [solicitudes, tarjetas, usuarios],
    );
    await client.query('DELETE FROM historial_solicitud WHERE solicitud_id = ANY($1)', [
      solicitudes,
    ]);
    await client.query('DELETE FROM elemento_solicitado WHERE id = ANY($1)', [tarjetas]);
    await client.query('DELETE FROM solicitud WHERE id = ANY($1)', [solicitudes]);
    await client.query('DELETE FROM usuario WHERE id = ANY($1)', [usuarios]);
    if (counter) {
      // The numbers the spec used are free again: the counter goes back to what it was.
      await client.query('DELETE FROM folio_contador WHERE NOT (anio = ANY($1))', [
        [...counter.keys()],
      ]);
      for (const [anio, ultimo] of counter) {
        await client.query('UPDATE folio_contador SET ultimo = $2 WHERE anio = $1', [anio, ultimo]);
      }
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

/**
 * Waits until some statement of the test database is waiting for a row lock: the proof that the second
 * transaction really is blocked behind the first one, so the test does not depend on timing.
 */
export async function waitUntilBlocked(timeoutMs = 10_000): Promise<void> {
  const client = adminClient();
  await client.connect();
  try {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const { rows } = await client.query<{ waiting: number }>(
        `SELECT count(*)::int AS waiting FROM pg_stat_activity
          WHERE datname = $1 AND wait_event_type = 'Lock'`,
        [TEST_DATABASE],
      );
      if (rows[0].waiting > 0) return;
      if (Date.now() > deadline) throw new Error('No statement is waiting for a lock.');
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  } finally {
    await client.end();
  }
}
