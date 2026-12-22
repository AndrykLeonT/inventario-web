// Creating a servicio with its extension and its relations through ServicioService, with real roles
// (HT-17, D-80, D-95, D-97). The service opens its own transaction through TransactionService; to keep the
// tests in a rollback it is built over `transactionOver`, which reuses the transaction of the test. The one
// test that needs a real COMMIT (the deferred "servicio without extension" check) uses `database` directly.
import { afterAll, describe, expect, it } from 'vitest';
import { ServicioService } from '../src/inventario/servicio.service.js';
import type { CrearServicioInput } from '../src/inventario/servicio.js';
import {
  RegistroConflictError,
  readDatabaseError,
  translateServicioError,
} from '../src/prisma/database-error.js';
import { PERMISSION_PATTERN } from './utils/db.ts';
import {
  closeDatabase,
  database,
  inRollback,
  transactionOver,
  type Tx,
} from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;
const DBA = { rol: 'rol_dba', usuarioId: 1 } as const;
const PROGRAMADOR = { rol: 'rol_programador', usuarioId: 1 } as const;

const serviceOver = (tx: Tx) => new ServicioService(transactionOver(tx));

/** How many rows the extension table of `tipo` has for the servicio. (`tx[tipo].count` is a union of three.) */
function countExtension(tx: Tx, tipo: 'aplicacion' | 'api' | 'base_datos', servicio_id: number) {
  const where = { servicio_id };
  switch (tipo) {
    case 'aplicacion':
      return tx.aplicacion.count({ where });
    case 'api':
      return tx.api.count({ where });
    case 'base_datos':
      return tx.base_datos.count({ where });
  }
}

async function createProyecto(tx: Tx, nombre = 'Proyecto HT-17') {
  const dependencia = await tx.dependencia.create({ data: { nombre: `Dependencia ${nombre}` } });
  return tx.proyecto.create({ data: { nombre, dependencia_id: dependencia.id } });
}

const aplicacion = (proyecto_id: number, nombre = 'App HT-17'): CrearServicioInput => ({
  tipo: 'aplicacion',
  servicio: { nombre, proyecto_id },
  extension: { lenguaje_framework: 'Svelte' },
});
const api = (proyecto_id: number, nombre = 'API HT-17'): CrearServicioInput => ({
  tipo: 'api',
  servicio: { nombre, proyecto_id },
  extension: { version_api: 'v1' },
});
const baseDatos = (proyecto_id: number, nombre = 'BD HT-17'): CrearServicioInput => ({
  tipo: 'base_datos',
  servicio: { nombre, proyecto_id },
  extension: { motor: 'PostgreSQL' },
});

/** The three types of servicio of one project, created through the service. */
async function threeServicios(tx: Tx) {
  const service = serviceOver(tx);
  const proyecto = await createProyecto(tx);
  const app = await service.crear(ADMIN, aplicacion(proyecto.id));
  const apiServicio = await service.crear(ADMIN, api(proyecto.id));
  const bd = await service.crear(ADMIN, baseDatos(proyecto.id));
  return { service, proyecto, app: app.id, api: apiServicio.id, bd: bd.id };
}

interface HistorialRow {
  accion: string;
  campo: string | null;
  valor_anterior: string | null;
  usuario_id: number;
  cambio_id: string;
}

const historial = (tx: Tx, tabla: string, registroId: number) =>
  tx.$queryRaw<HistorialRow[]>`
    SELECT accion::text, campo, valor_anterior, usuario_id, cambio_id::text
      FROM historial_cambios
     WHERE tabla = ${tabla} AND registro_id = ${registroId}
     ORDER BY id`;

/** Runs `fn` in a transaction and returns the error it ends with (the transaction rolls back). */
async function errorOf(fn: (tx: Tx) => Promise<unknown>, context = ADMIN): Promise<unknown> {
  const outcome = await database.run(context, fn).then(
    () => undefined,
    (error: unknown) => ({ error }),
  );
  if (!outcome) throw new Error('Expected an error, but it ran.');
  return outcome.error;
}

async function conflictOf(fn: (tx: Tx) => Promise<unknown>): Promise<RegistroConflictError> {
  const error = translateServicioError(await errorOf(fn));
  expect(error).toBeInstanceOf(RegistroConflictError);
  return error as RegistroConflictError;
}

describe('crear: servicio and extension in one transaction', () => {
  it.each([
    ['aplicacion', aplicacion],
    ['api', api],
    ['base_datos', baseDatos],
  ] as const)('%s: creates both rows and the database accepts the commit', async (tipo, build) => {
    const created = await inRollback(ADMIN, async (tx) => {
      const proyecto = await createProyecto(tx);
      const servicio = await serviceOver(tx).crear(ADMIN, build(proyecto.id));
      await tx.$executeRaw`SET CONSTRAINTS ALL IMMEDIATE`; // the check that the COMMIT would make
      const extension = await countExtension(tx, tipo, servicio.id);
      return { servicio, extension };
    });
    expect(created.servicio.tipo).toBe(tipo);
    expect(created.extension).toBe(1);
  });

  it('the servicio and its extension share one cambio_id and the user of the transaction', async () => {
    const { servicio, extension } = await inRollback(ADMIN, async (tx) => {
      const proyecto = await createProyecto(tx);
      const creado = await serviceOver(tx).crear(ADMIN, aplicacion(proyecto.id));
      return {
        servicio: await historial(tx, 'servicio', creado.id),
        extension: await historial(tx, 'aplicacion', creado.id),
      };
    });
    expect(servicio.map((r) => r.accion)).toEqual(['crear']);
    expect(extension.map((r) => r.accion)).toEqual(['crear']);
    expect(servicio[0].cambio_id).toBe(extension[0].cambio_id);
    expect([servicio[0].usuario_id, extension[0].usuario_id]).toEqual([1, 1]);
  });

  it('two creations have different cambio_id; a cambioId given by the caller is kept', async () => {
    const rows = await inRollback(ADMIN, async (tx) => {
      const service = serviceOver(tx);
      const proyecto = await createProyecto(tx);
      const first = await service.crear(ADMIN, aplicacion(proyecto.id, 'Primera'));
      const second = await service.crear(ADMIN, aplicacion(proyecto.id, 'Segunda'));
      const cambioId = '3f2b8c1e-5a4d-4c8e-9b7a-1d2e3f4a5b6c';
      const third = await service.crear({ ...ADMIN, cambioId }, api(proyecto.id, 'Tercera'));
      return {
        first: (await historial(tx, 'servicio', first.id))[0].cambio_id,
        second: (await historial(tx, 'servicio', second.id))[0].cambio_id,
        third: (await historial(tx, 'api', third.id))[0].cambio_id,
        cambioId,
      };
    });
    expect(rows.first).not.toBe(rows.second);
    expect(rows.third).toBe(rows.cambioId);
  });

  it('a DBA can create it too', async () => {
    const created = await inRollback(ADMIN, async (tx) => {
      const proyecto = await createProyecto(tx);
      return serviceOver(tx).crear(DBA, baseDatos(proyecto.id));
    });
    expect(created.tipo).toBe('base_datos');
  });

  it('a type that does not exist is refused before touching the database', async () => {
    await expect(
      database.run(ADMIN, (tx) =>
        serviceOver(tx).crear(ADMIN, {
          tipo: 'vm',
          servicio: { nombre: 'x', proyecto_id: 1 },
          extension: {},
        } as unknown as CrearServicioInput),
      ),
    ).rejects.toThrow(/Unknown servicio type/);
  });

  it('a repeated name in the same project and type says so', async () => {
    const conflict = await conflictOf(async (tx) => {
      const service = serviceOver(tx);
      const proyecto = await createProyecto(tx);
      await service.crear(ADMIN, aplicacion(proyecto.id, 'Mismo nombre'));
      await service.crear(ADMIN, aplicacion(proyecto.id, '  MISMO nombre '));
    });
    expect(conflict.kind).toBe('nombre_duplicado');
    expect(conflict.message).toMatch(/Ya existe un servicio vigente/);
  });

  it('the same name in another type is fine', async () => {
    await inRollback(ADMIN, async (tx) => {
      const service = serviceOver(tx);
      const proyecto = await createProyecto(tx);
      await service.crear(ADMIN, aplicacion(proyecto.id, 'Igual'));
      await service.crear(ADMIN, api(proyecto.id, 'Igual'));
    });
  });
});

describe('what the database refuses about servicio and extension', () => {
  it('a servicio without its extension is refused when the transaction commits', async () => {
    const error = await errorOf(async (tx) => {
      const proyecto = await createProyecto(tx);
      await tx.servicio.create({
        data: { tipo: 'api', nombre: 'Sin extensión', proyecto_id: proyecto.id },
        select: { id: true },
      });
      // no extension row: the deferred trigger fires at COMMIT, when the callback returns
    });
    expect(readDatabaseError(error).message).toMatch(/no tiene su fila de extensión/);
    const translated = translateServicioError(error);
    expect(translated).toBeInstanceOf(RegistroConflictError);
    expect((translated as RegistroConflictError).kind).toBe('extension_faltante');
  });

  it('when that commit fails nothing is left behind (not the servicio, not the proyecto)', async () => {
    await errorOf(async (tx) => {
      const proyecto = await createProyecto(tx, 'Proyecto que no debe quedar');
      await tx.servicio.create({
        data: { tipo: 'api', nombre: 'Sin extensión', proyecto_id: proyecto.id },
        select: { id: true },
      });
    });
    const [proyectos, servicios] = await database.run(ADMIN, async (tx) =>
      Promise.all([
        tx.proyecto.count({ where: { nombre: 'Proyecto que no debe quedar' } }),
        tx.servicio.count({ where: { nombre: 'Sin extensión' } }),
      ]),
    );
    expect([proyectos, servicios]).toEqual([0, 0]);
  });

  it('an extension of another type than its servicio is refused', async () => {
    const conflict = await conflictOf(async (tx) => {
      const proyecto = await createProyecto(tx);
      const app = await serviceOver(tx).crear(ADMIN, aplicacion(proyecto.id));
      await tx.api.create({ data: { servicio_id: app.id }, select: { servicio_id: true } });
    });
    expect(conflict.kind).toBe('tipo_extension_invalido');
    expect(conflict.message).toMatch(/es de tipo aplicacion, no de tipo api/);
  });

  it('the type of a servicio does not change after creation', async () => {
    const error = await errorOf(async (tx) => {
      const proyecto = await createProyecto(tx);
      const app = await serviceOver(tx).crear(ADMIN, aplicacion(proyecto.id));
      await tx.servicio.update({ where: { id: app.id }, data: { tipo: 'api' } });
    });
    expect(readDatabaseError(error).message).toMatch(/El tipo de un servicio no cambia/);
  });
});

describe('who may create (D-97)', () => {
  it('a programador cannot create a servicio', async () => {
    const error = await errorOf(async (tx) => {
      const proyecto = await createProyecto(tx);
      await serviceOver(tx).crear(PROGRAMADOR, aplicacion(proyecto.id));
    });
    expect(readDatabaseError(error).message).toMatch(PERMISSION_PATTERN);
  });

  it('a programador cannot change relations either', async () => {
    const error = await errorOf(async (tx) => {
      const { service, app, api: apiId } = await threeServicios(tx);
      await service.reemplazarRelaciones(PROGRAMADOR, app, [apiId]);
    });
    expect(readDatabaseError(error).message).toMatch(PERMISSION_PATTERN);
  });
});

describe('reemplazarRelaciones', () => {
  const relaciones = (tx: Tx, origenId: number) =>
    tx.servicio_relacion.findMany({
      where: { origen_id: origenId },
      select: { destino_id: true },
      orderBy: { destino_id: 'asc' },
    });

  it('an aplicacion consumes an API, an API queries a database', async () => {
    const result = await inRollback(ADMIN, async (tx) => {
      const s = await threeServicios(tx);
      await s.service.reemplazarRelaciones(ADMIN, s.app, [s.api]);
      await s.service.reemplazarRelaciones(ADMIN, s.api, [s.bd]);
      return { s, delApp: await relaciones(tx, s.app), delApi: await relaciones(tx, s.api) };
    });
    expect(result.delApp.map((r) => r.destino_id)).toEqual([result.s.api]);
    expect(result.delApi.map((r) => r.destino_id)).toEqual([result.s.bd]);
  });

  it('replaces: adds the new ones, removes the ones left out and leaves the rest alone', async () => {
    const { s, final, rows } = await inRollback(ADMIN, async (tx) => {
      const s = await threeServicios(tx);
      await s.service.reemplazarRelaciones(ADMIN, s.app, [s.api, s.bd]);
      await s.service.reemplazarRelaciones(ADMIN, s.app, [s.bd]); // the API leaves
      const final = await relaciones(tx, s.app);
      const rows = await tx.$queryRaw<{ accion: string }[]>`
        SELECT accion::text FROM historial_cambios
         WHERE tabla = 'servicio_relacion' AND usuario_id = ${ADMIN.usuarioId} ORDER BY id`;
      return { s, final, rows };
    });
    expect(final.map((r) => r.destino_id)).toEqual([s.bd]);
    // two inserted, one deleted: the one that stayed left no row of its own
    expect(rows.map((r) => r.accion)).toEqual(['crear', 'crear', 'eliminar']);
  });

  it('an empty list removes them all; repeating a replace changes nothing', async () => {
    const result = await inRollback(ADMIN, async (tx) => {
      const s = await threeServicios(tx);
      await s.service.reemplazarRelaciones(ADMIN, s.app, [s.api]);
      await s.service.reemplazarRelaciones(ADMIN, s.app, [s.api]); // the same again
      const same = await relaciones(tx, s.app);
      await s.service.reemplazarRelaciones(ADMIN, s.app, []);
      return { same, empty: await relaciones(tx, s.app) };
    });
    expect(result.same).toHaveLength(1);
    expect(result.empty).toHaveLength(0);
  });

  it('the same destination twice in the list is one relation', async () => {
    const found = await inRollback(ADMIN, async (tx) => {
      const s = await threeServicios(tx);
      await s.service.reemplazarRelaciones(ADMIN, s.app, [s.api, s.api]);
      return relaciones(tx, s.app);
    });
    expect(found).toHaveLength(1);
  });

  it('a database does not consume or query anything', async () => {
    const conflict = await conflictOf(async (tx) => {
      const s = await threeServicios(tx);
      await s.service.reemplazarRelaciones(ADMIN, s.bd, [s.app]);
    });
    expect(conflict.kind).toBe('relacion_invalida');
    expect(conflict.message).toMatch(/solo es consultada/);
  });

  it('a servicio does not relate to itself', async () => {
    const conflict = await conflictOf(async (tx) => {
      const s = await threeServicios(tx);
      await s.service.reemplazarRelaciones(ADMIN, s.app, [s.app]);
    });
    expect(conflict.kind).toBe('relacion_invalida');
    expect(conflict.message).toMatch(/consigo mismo/);
  });

  it('what the caller sends is validated before touching the database', async () => {
    const service = new ServicioService({} as never); // it must not even reach the transaction
    await expect(service.reemplazarRelaciones(ADMIN, 0, [1])).rejects.toThrow(/origenId/);
    await expect(service.reemplazarRelaciones(ADMIN, 1, [1.5])).rejects.toThrow(/destinoIds/);
    await expect(service.reemplazarRelaciones(ADMIN, 1, 'x' as never)).rejects.toThrow(
      /destinoIds/,
    );
  });
});
