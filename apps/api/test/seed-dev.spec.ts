// The development seed (HT-15, D-101) must keep loading as db/ changes: the database enforces its rules on every
// row, so a rule that changes would silently break `pnpm db:seed` until someone runs it. This test loads the
// seed into a temporary database (never into "inventario" nor into the test one, which must stay empty) and
// checks what the screens will need. The temporary database is dropped at the end.
import { todayLocal, tomorrowLocal } from '@inventario/shared';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, databaseUrl, readConnection } from '../scripts/lib/create-database.ts';
import { countRows, seedDev } from '../scripts/lib/seed-dev.ts';

const TEMPORARY = 'inventario_pruebas_semilla';

let url: string;
let client: pg.Client;

/** One query against the seeded database, as superuser. */
async function query<T extends pg.QueryResultRow>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return (await client.query<T>(sql, params)).rows;
}

beforeAll(async () => {
  await createDatabase({ name: TEMPORARY, recreate: true });
  url = databaseUrl(readConnection().adminUrl, TEMPORARY);
  await seedDev(url);
  client = new pg.Client({ connectionString: url });
  await client.connect();
});

afterAll(async () => {
  await client?.end();
  const admin = new pg.Client({
    connectionString: databaseUrl(readConnection().adminUrl, 'postgres'),
  });
  await admin.connect();
  try {
    await admin.query(`DROP DATABASE IF EXISTS ${pg.escapeIdentifier(TEMPORARY)} WITH (FORCE)`);
  } finally {
    await admin.end();
  }
});

describe('development seed', () => {
  it('fills every kind of record that the screens need', async () => {
    const counts = await countRows(url);
    expect(counts.usuario).toBe(9); // the first administrator and eight fictitious users
    expect(counts.dependencia).toBe(4);
    expect(counts.area).toBe(7);
    expect(counts.forti).toBe(3);
    expect(counts.red).toBe(3);
    expect(counts.vlan).toBe(5);
    expect(counts.ip).toBe(13);
    expect(counts.host_fisico).toBe(3);
    expect(counts.servidor_virtual).toBe(6);
    expect(counts.proyecto).toBe(6);
    expect(counts.servicio).toBe(13);
    expect(counts.solicitud).toBe(7);
    expect(counts.respaldo_base_datos).toBeGreaterThanOrEqual(3);
    expect(counts.servicio_relacion).toBe(7);
    expect(counts.historial_solicitud).toBeGreaterThan(counts.solicitud);
    expect(counts.historial_cambios).toBeGreaterThan(100);
  });

  it('has the three roles, an inactive user, and none with a usable password', async () => {
    const roles = await query<{ rol: string; n: number }>(
      `SELECT rol::text, count(*)::int AS n FROM usuario GROUP BY rol ORDER BY rol`,
    );
    expect(roles).toEqual([
      { rol: 'administrador', n: 2 },
      { rol: 'programador', n: 4 },
      { rol: 'trabajador', n: 3 },
    ]);
    const [{ inactivos }] = await query<{ inactivos: number }>(
      `SELECT count(*)::int AS inactivos FROM usuario WHERE NOT activo`,
    );
    expect(inactivos).toBe(1);
    const [{ validos }] = await query<{ validos: number }>(
      `SELECT count(*)::int AS validos FROM usuario WHERE contrasena_hash NOT LIKE '!%'`,
    );
    expect(validos).toBe(0); // the seed never invents a password
  });

  it('puts the solicitudes in all six states, with consecutive folios', async () => {
    const estados = await query<{ estado: string }>(
      `SELECT DISTINCT estado::text FROM solicitud ORDER BY 1`,
    );
    expect(estados.map((e) => e.estado)).toEqual([
      'asignado',
      'cancelado',
      'en_curso',
      'finalizado',
      'pendiente',
      'solicitado',
    ]);
    const folios = await query<{ folio: string }>(`SELECT folio FROM solicitud ORDER BY id`);
    const year = todayLocal().slice(0, 4);
    expect(folios.map((f) => f.folio)).toEqual(
      Array.from({ length: 7 }, (_, i) => `SOL-${year}-${String(i + 1).padStart(4, '0')}`),
    );
  });

  it('has solicitudes of every programador and in every stage of the work', async () => {
    const porProgramador = await query<{ usuario: string; n: number }>(
      `SELECT u.usuario, count(*)::int AS n FROM solicitud s JOIN usuario u ON u.id = s.creado_por_id
        GROUP BY u.usuario ORDER BY u.usuario`,
    );
    expect(porProgramador.map((p) => p.usuario)).toEqual([
      'prog_demo1',
      'prog_demo2',
      'prog_demo3',
    ]);
    const [{ sinCrear, creadas }] = await query<{ sinCrear: number; creadas: number }>(
      `SELECT count(*) FILTER (WHERE servicio_id IS NULL)::int AS "sinCrear",
              count(*) FILTER (WHERE servicio_id IS NOT NULL)::int AS creadas
         FROM elemento_solicitado`,
    );
    expect(sinCrear).toBeGreaterThan(0);
    expect(creadas).toBeGreaterThan(0);
    // one solicitud edited after being assigned, one reassigned, one reopened, one cancelled
    const eventos = await query<{ evento: string }>(
      `SELECT DISTINCT evento::text FROM historial_solicitud ORDER BY 1`,
    );
    expect(eventos.map((e) => e.evento)).toEqual([
      'asignada',
      'cambio_estado',
      'cancelada',
      'creada',
      'editada',
      'elemento_creado',
      'reabierta',
      'reasignada',
    ]);
  });

  it('every finalizado solicitud has all its tarjetas created', async () => {
    const [{ pendientes }] = await query<{ pendientes: number }>(
      `SELECT count(*)::int AS pendientes FROM elemento_solicitado e JOIN solicitud s ON s.id = e.solicitud_id
        WHERE s.estado = 'finalizado' AND e.servicio_id IS NULL AND e.retirado_en IS NULL`,
    );
    expect(pendientes).toBe(0);
  });

  it('what a cancelled solicitud created expires tomorrow, with the note of the cancellation', async () => {
    const rows = await query<{ nombre: string; fecha: string; notas: string }>(
      `SELECT s.nombre, s.fecha_vencimiento::text AS fecha, s.notas
         FROM servicio s JOIN elemento_solicitado e ON e.servicio_id = s.id
         JOIN solicitud sol ON sol.id = e.solicitud_id
        WHERE sol.estado = 'cancelado'`,
    );
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.fecha, row.nombre).toBe(tomorrowLocal());
      expect(row.notas).toBe('La solicitud de creación del programador fue cancelada');
    }
  });

  it('spreads the vencimientos so every range of "Servicios por vencer" has something', async () => {
    const days = await query<{ dias: number }>(
      `SELECT DISTINCT (fecha_vencimiento - hoy_local())::int AS dias FROM (
         SELECT fecha_vencimiento FROM servicio WHERE eliminado_en IS NULL
         UNION ALL SELECT fecha_vencimiento FROM proyecto WHERE eliminado_en IS NULL
         UNION ALL SELECT fecha_vencimiento FROM servidor_virtual WHERE eliminado_en IS NULL
         UNION ALL SELECT fecha_vencimiento FROM ip WHERE eliminado_en IS NULL
         UNION ALL SELECT fecha_vencimiento FROM vlan WHERE eliminado_en IS NULL) t
        WHERE fecha_vencimiento IS NOT NULL ORDER BY 1`,
    );
    expect(days.map((d) => d.dias)).toEqual([1, 3, 20, 45, 120]);
    const [{ indefinidos }] = await query<{ indefinidos: number }>(
      `SELECT count(*)::int AS indefinidos FROM servicio WHERE fecha_vencimiento IS NULL`,
    );
    expect(indefinidos).toBeGreaterThan(0);
  });

  it('has deleted and inactive records, to test "mostrar eliminados" and the states', async () => {
    for (const table of ['proyecto', 'servicio', 'ip']) {
      const [{ n }] = await query<{ n: number }>(
        `SELECT count(*)::int AS n FROM ${pg.escapeIdentifier(table)} WHERE eliminado_en IS NOT NULL`,
      );
      expect(n, table).toBeGreaterThan(0);
    }
    for (const table of ['vlan', 'host_fisico', 'servidor_virtual', 'servicio']) {
      const [{ n }] = await query<{ n: number }>(
        `SELECT count(*)::int AS n FROM ${pg.escapeIdentifier(table)} WHERE estado = 'inactivo'`,
      );
      expect(n, table).toBeGreaterThan(0);
    }
  });

  it('contains nothing real: documentation IP ranges, ".invalid" domains and "Demo" names', async () => {
    const [{ fuera }] = await query<{ fuera: number }>(
      `SELECT count(*)::int AS fuera FROM ip WHERE direccion !~ '^(192\\.0\\.2|198\\.51\\.100|203\\.0\\.113)\\.'`,
    );
    expect(fuera).toBe(0);
    const [{ dominios }] = await query<{ dominios: number }>(
      `SELECT count(*)::int AS dominios FROM aplicacion
        WHERE host_fqdn IS NOT NULL AND host_fqdn NOT LIKE '%.invalid'`,
    );
    expect(dominios).toBe(0);
    const [{ sinDemo }] = await query<{ sinDemo: number }>(
      `SELECT count(*)::int AS "sinDemo" FROM proyecto WHERE nombre NOT LIKE '%Demo%'`,
    );
    expect(sinDemo).toBe(0);
  });

  it('records the changes of the inventory in the history, signed by the users who made them', async () => {
    // historial_cambios covers the inventory, not the solicitudes (those have their own history), so the
    // programadores and the administrator who only assigned never appear here.
    const actors = await query<{ usuario: string }>(
      `SELECT DISTINCT u.usuario FROM historial_cambios h JOIN usuario u ON u.id = h.usuario_id ORDER BY 1`,
    );
    expect(actors.map((a) => a.usuario)).toEqual(['admin', 'dba_demo1', 'dba_demo2', 'dba_demo3']);
    const [{ firmados }] = await query<{ firmados: number }>(
      `SELECT count(DISTINCT h.usuario_id)::int AS firmados FROM historial_cambios h
        WHERE h.tabla = 'servicio' AND h.accion = 'importar'`,
    );
    expect(firmados).toBeGreaterThan(1); // services were created by more than one DBA
    const acciones = await query<{ accion: string }>(
      `SELECT DISTINCT accion::text FROM historial_cambios WHERE tabla = 'proyecto' ORDER BY 1`,
    );
    expect(acciones.map((a) => a.accion)).toContain('importar');
  });

  it('refuses to load again over data that is already there, and writes nothing', async () => {
    const before = await countRows(url);
    await expect(seedDev(url)).rejects.toThrow(/already has inventory data/);
    expect(await countRows(url)).toEqual(before);
  });
});
