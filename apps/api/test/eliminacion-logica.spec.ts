// Logical deletion through EliminacionLogicaService with real roles (HT-06, D-76, D-87, D-97).
// The service opens its own transaction through TransactionService. To keep the tests in a rollback, the
// service is built over a TransactionService stand-in that reuses the transaction of the test: it assumes the
// role and sets the variables exactly as the real one does (same validateContext), but does not open another.
import { afterAll, describe, expect, it } from 'vitest';
import { EliminacionLogicaService } from '../src/inventario/eliminacion-logica.service.js';
import {
  ELIMINABLES,
  filtroEliminados,
  soloVigentes,
  type TablaEliminable,
} from '../src/inventario/eliminacion-logica.js';
import {
  RegistroConflictError,
  RegistroNotFoundError,
  readDatabaseError,
} from '../src/prisma/database-error.js';
import { validateContext, type TransactionContext } from '../src/prisma/transaction-context.js';
import type { TransactionService } from '../src/prisma/transaction.service.js';
import { actAs, closeDatabase, database, inRollback, type Tx } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;

const APP_VARIABLES = ['app.solicitud_id', 'app.accion', 'app.nota', 'app.cambio_id'] as const;

/** The service, working inside the transaction `tx` of the test. */
function serviceOver(tx: Tx): EliminacionLogicaService {
  const transaction = {
    run: async <T>(context: TransactionContext, fn: (tx: Tx) => Promise<T>) => {
      await actAs(tx, context.rol, context.usuarioId);
      for (const name of APP_VARIABLES) await tx.$queryRaw`SELECT set_config(${name}, '', true)`;
      for (const [name, value] of validateContext(context)) {
        if (name !== 'app.usuario_id')
          await tx.$queryRaw`SELECT set_config(${name}, ${value}, true)`;
      }
      return fn(tx);
    },
  } as unknown as TransactionService;
  return new EliminacionLogicaService(transaction);
}

/** One record of each table, linked as the inventory does. Created as administrador. */
async function fixture(tx: Tx) {
  const dependencia = await tx.dependencia.create({ data: { nombre: 'Dependencia HT-06' } });
  const proyecto = await tx.proyecto.create({
    data: { nombre: 'Proyecto HT-06', dependencia_id: dependencia.id },
  });
  const forti = await tx.forti.create({ data: { nombre: 'Forti HT-06' }, select: { id: true } });
  const red = await tx.red.create({ data: { nombre: 'Red HT-06', forti_id: forti.id } });
  const vlan = await tx.vlan.create({
    data: { nombre: 'VLAN HT-06', red_id: red.id, forti_id: forti.id },
  });
  const tipoIp = await tx.tipo_asignacion_ip.create({
    data: { nombre: 'Tipo de IP HT-06' },
    select: { id: true },
  });
  const ip = await tx.ip.create({
    data: { direccion: '10.99.0.10', vlan_id: vlan.id, tipo_asignacion_id: tipoIp.id },
  });
  const host = await tx.host_fisico.create({ data: { nombre: 'Host HT-06' } });
  const vm = await tx.servidor_virtual.create({
    data: { nombre: 'VM HT-06', host_fisico_id: host.id, ip_id: ip.id },
  });
  const servicio = await tx.servicio.create({
    data: {
      tipo: 'base_datos',
      nombre: 'BD HT-06',
      proyecto_id: proyecto.id,
      servidor_virtual_id: vm.id,
    },
  });
  await tx.base_datos.create({ data: { servicio_id: servicio.id } });
  const respaldo = await tx.respaldo_base_datos.create({ data: { base_datos_id: servicio.id } });
  return {
    ids: {
      red: red.id,
      vlan: vlan.id,
      ip: ip.id,
      host_fisico: host.id,
      servidor_virtual: vm.id,
      proyecto: proyecto.id,
      servicio: servicio.id,
      respaldo_base_datos: respaldo.id,
    } satisfies Record<TablaEliminable, number>,
    vlanId: vlan.id,
    tipoIpId: tipoIp.id,
    dependenciaId: dependencia.id,
    projectId: proyecto.id,
  };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

/** Runs `fn` in a transaction with the fixture and always rolls back. */
const withFixture = <T>(
  fn: (tx: Tx, service: EliminacionLogicaService, f: Fixture) => Promise<T>,
) => inRollback(ADMIN, async (tx) => fn(tx, serviceOver(tx), await fixture(tx)));

/** The error that `fn` ends with (the transaction rolls back); fails if there is none. */
async function errorOf(
  fn: (tx: Tx, service: EliminacionLogicaService, f: Fixture) => Promise<unknown>,
): Promise<unknown> {
  const outcome = await database
    .run(ADMIN, async (tx) => fn(tx, serviceOver(tx), await fixture(tx)))
    .then(
      () => undefined,
      (error: unknown) => ({ error }),
    );
  if (!outcome) throw new Error('Expected an error, but it ran.');
  return outcome.error;
}

async function conflictOf(
  fn: (tx: Tx, service: EliminacionLogicaService, f: Fixture) => Promise<unknown>,
): Promise<RegistroConflictError> {
  const error = await errorOf(fn);
  expect(error).toBeInstanceOf(RegistroConflictError);
  return error as RegistroConflictError;
}

const historyOf = (tx: Tx, tabla: string, id: number) =>
  tx.$queryRaw<{ accion: string; nota: string | null; usuario_id: number }[]>`
    SELECT accion::text, nota, usuario_id FROM historial_cambios
     WHERE tabla = ${tabla} AND registro_id = ${id} AND campo IS NULL ORDER BY id`;

// Leaves first, so that nothing current depends on what is deleted; restoring goes the other way round.
const DELETE_ORDER: TablaEliminable[] = [
  'respaldo_base_datos',
  'servicio',
  'servidor_virtual',
  'ip',
  'host_fisico',
  'vlan',
  'red',
  'proyecto',
];

describe('eliminar and restaurar', () => {
  it('cover the eight tables of the inventory', () => {
    expect([...ELIMINABLES].sort()).toEqual([...DELETE_ORDER].sort());
  });

  it('delete and restore every table: one history row of each, with the user and the reason', async () => {
    const result = await withFixture(async (tx, service, f) => {
      for (const tabla of DELETE_ORDER) await service.eliminar(ADMIN, tabla, f.ids[tabla]);
      const eliminados = await tx.proyecto.findMany({
        where: filtroEliminados('eliminados'),
        select: { id: true },
      });
      const vigentes = await tx.proyecto.findMany({
        where: soloVigentes,
        select: { id: true },
      });
      for (const tabla of [...DELETE_ORDER].reverse()) {
        await service.restaurar(ADMIN, tabla, f.ids[tabla], `Restaurado ${tabla}`);
      }
      const history: Record<string, { accion: string; nota: string | null; usuario_id: number }[]> =
        {};
      for (const tabla of DELETE_ORDER) history[tabla] = await historyOf(tx, tabla, f.ids[tabla]);
      const back = await tx.proyecto.findMany({ where: soloVigentes, select: { id: true } });
      return { f, eliminados, vigentes, history, back };
    });
    expect(result.eliminados.map((p) => p.id)).toEqual([result.f.ids.proyecto]);
    expect(result.vigentes).toEqual([]);
    expect(result.back.map((p) => p.id)).toEqual([result.f.ids.proyecto]);
    for (const tabla of DELETE_ORDER) {
      const rows = result.history[tabla].filter((r) => r.accion !== 'crear');
      expect(
        rows.map((r) => r.accion),
        tabla,
      ).toEqual(['eliminar', 'restaurar']);
      expect(rows[1], tabla).toMatchObject({ nota: `Restaurado ${tabla}`, usuario_id: 1 });
    }
  });

  it('deleting a server frees its IP, which stays current', async () => {
    const ip = await withFixture(async (tx, service, f) => {
      await service.eliminar(ADMIN, 'servicio', f.ids.servicio); // the VM must have no services
      await service.eliminar(ADMIN, 'servidor_virtual', f.ids.servidor_virtual);
      return tx.ip.findUniqueOrThrow({
        where: { id: f.ids.ip },
        select: { eliminado_en: true },
      });
    });
    expect(ip.eliminado_en).toBeNull();
  });
});

describe('rejections of the database, as domain errors', () => {
  it.each([
    ['proyecto', 'servicios vigentes'],
    ['servidor_virtual', 'servicios vigentes'],
    ['host_fisico', 'servidores virtuales vigentes'],
    ['vlan', 'IP vigentes'],
    ['red', 'VLAN vigentes'],
  ] as const)('deleting a %s with current dependents', async (tabla, text) => {
    const error = await conflictOf((_tx, service, f) =>
      service.eliminar(ADMIN, tabla, f.ids[tabla]),
    );
    expect(error.kind).toBe('dependientes_vigentes');
    expect(error.message).toContain(text);
  });

  it('deleting an IP assigned to a server', async () => {
    const error = await conflictOf((_tx, service, f) => service.eliminar(ADMIN, 'ip', f.ids.ip));
    expect(error.kind).toBe('dependientes_vigentes');
  });

  it('restoring with a deleted parent', async () => {
    const error = await conflictOf(async (_tx, service, f) => {
      await service.eliminar(ADMIN, 'respaldo_base_datos', f.ids.respaldo_base_datos);
      await service.eliminar(ADMIN, 'servicio', f.ids.servicio);
      await service.eliminar(ADMIN, 'proyecto', f.ids.proyecto);
      await service.restaurar(ADMIN, 'servicio', f.ids.servicio, 'Prueba');
    });
    expect(error.kind).toBe('padre_eliminado');
    expect(error.message).toContain('proyecto');
  });

  it('restoring a value that already exists current (the same IP)', async () => {
    const error = await conflictOf(async (tx, service, f) => {
      const otra = await tx.ip.create({
        data: { direccion: '10.99.0.20', vlan_id: f.vlanId, tipo_asignacion_id: f.tipoIpId },
      });
      await service.eliminar(ADMIN, 'ip', otra.id);
      await tx.ip.create({
        data: { direccion: '10.99.0.20', vlan_id: f.vlanId, tipo_asignacion_id: f.tipoIpId },
      });
      await service.restaurar(ADMIN, 'ip', otra.id, 'Prueba');
    });
    expect(error.kind).toBe('valor_unico_vigente');
    expect(error.constraint).toBe('uq_ip_direccion');
  });

  it('restoring without a reason is refused before reaching the database', async () => {
    for (const motivo of ['', '   ']) {
      const error = await conflictOf(async (_tx, service, f) => {
        await service.eliminar(ADMIN, 'respaldo_base_datos', f.ids.respaldo_base_datos);
        await service.restaurar(ADMIN, 'respaldo_base_datos', f.ids.respaldo_base_datos, motivo);
      });
      expect(error.kind).toBe('motivo_requerido');
      expect(error.cause).toBeUndefined(); // it did not come from the database
    }
  });

  it('a record that does not exist, or that is already deleted, is not found', async () => {
    expect(
      await errorOf((_tx, service) => service.eliminar(ADMIN, 'proyecto', 999_999)),
    ).toBeInstanceOf(RegistroNotFoundError);
    const twice = await errorOf(async (_tx, service, f) => {
      await service.eliminar(ADMIN, 'respaldo_base_datos', f.ids.respaldo_base_datos);
      await service.eliminar(ADMIN, 'respaldo_base_datos', f.ids.respaldo_base_datos);
    });
    expect(twice).toBeInstanceOf(RegistroNotFoundError);
    const notDeleted = await errorOf((_tx, service, f) =>
      service.restaurar(ADMIN, 'proyecto', f.ids.proyecto, 'Prueba'),
    );
    expect(notDeleted).toBeInstanceOf(RegistroNotFoundError);
  });

  it('a table without logical deletion is refused', async () => {
    const service = serviceOver(undefined as unknown as Tx); // it fails before using the transaction
    await expect(service.eliminar(ADMIN, 'usuario' as never, 1)).rejects.toThrow(
      'Table without logical deletion',
    );
    await expect(service.eliminar(ADMIN, 'proyecto', 0)).rejects.toThrow('positive integer');
  });
});

describe('roles', () => {
  it('the programador cannot delete or restore: the database refuses and the error is not hidden', async () => {
    for (const accion of ['eliminar', 'restaurar'] as const) {
      const error = await errorOf(async (_tx, service, f) => {
        const programador = { rol: 'rol_programador', usuarioId: 1 } as const;
        if (accion === 'eliminar') await service.eliminar(programador, 'proyecto', f.ids.proyecto);
        else await service.restaurar(programador, 'proyecto', f.ids.proyecto, 'Prueba');
      });
      expect(error, accion).not.toBeInstanceOf(RegistroConflictError);
      expect(readDatabaseError(error).code, accion).toBe('42501');
    }
  });

  it('the DBA (trabajador) deletes and restores, as any user of the department (D-87)', async () => {
    await withFixture(async (tx, service, f) => {
      const dba = await tx.usuario.create({
        data: {
          nombre_completo: 'DBA HT-06',
          usuario: 'dba_ht06',
          contrasena_hash: 'hash-de-prueba',
          rol: 'trabajador',
        },
        select: { id: true },
      });
      const context = { rol: 'rol_dba', usuarioId: dba.id } as const;
      await service.eliminar(context, 'respaldo_base_datos', f.ids.respaldo_base_datos);
      await service.restaurar(context, 'respaldo_base_datos', f.ids.respaldo_base_datos, 'Prueba');
    });
  });
});
