// What a servicio consumes and queries (HU-14, D-80, D-128) with the real database and its real roles: the alta with
// its relations, the two directions of the detail, the ends that are eliminated, the history and the suggestions to
// choose them. Every test builds its data inside a transaction that ends in ROLLBACK. A statement that the database
// rejects aborts the transaction, so the test that provokes one ends with it.
import { afterAll, describe, expect, it } from 'vitest';
import type { AltaApiInput, AltaAplicacionInput } from '@inventario/shared';
import type { SessionUser } from '../src/auth/session.service.js';
import { contextOf } from '../src/auth/current-user.js';
import { FieldsException } from '../src/errors/fields.exception.js';
import { AltaService } from '../src/inventario/alta/alta.service.js';
import { EliminacionLogicaService } from '../src/inventario/eliminacion-logica.service.js';
import { DetalleService } from '../src/inventario/detalle/detalle.service.js';
import { ServicioService } from '../src/inventario/servicio.service.js';
import { SugerenciasService } from '../src/sugerencias/sugerencias.service.js';
import {
  actAs,
  closeDatabase,
  databaseError,
  inRollback,
  transactionOver,
  type Tx,
} from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;
const actor = (rol: SessionUser['rol']): SessionUser => ({ usuarioId: 1, rol }) as SessionUser;
const DBA = actor('trabajador');

const conServicios = <T>(
  fn: (
    s: { alta: AltaService; detalle: DetalleService; sugerencias: SugerenciasService },
    tx: Tx,
  ) => Promise<T>,
) =>
  inRollback(ADMIN, async (tx) => {
    const database = transactionOver(tx);
    return fn(
      {
        alta: new AltaService(database),
        detalle: new DetalleService(database),
        sugerencias: new SugerenciasService(database),
      },
      tx,
    );
  });

async function refused(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(FieldsException);
  const { code, fields } = error as FieldsException;
  return { status: (error as FieldsException).getStatus(), code, fields };
}

/** Two projects and a servicio of each type in them: what the relations point to. */
async function base(tx: Tx, alta: AltaService) {
  await actAs(tx, 'rol_administrador', 1);
  const dependencia = await tx.dependencia.create({ data: { nombre: 'Dependencia HU-14' } });
  const proyecto = await tx.proyecto.create({
    data: { nombre: 'Proyecto HU-14', dependencia_id: dependencia.id },
  });
  const otro = await tx.proyecto.create({
    data: { nombre: 'Otro proyecto HU-14', dependencia_id: dependencia.id },
  });
  const app = await alta.crear(DBA, {
    entidad: 'aplicacion',
    datos: { nombre: 'App HU-14', proyectoId: proyecto.id, activo: true },
  });
  const api = await alta.crear(DBA, {
    entidad: 'api',
    datos: { nombre: 'API HU-14', proyectoId: proyecto.id, activo: true },
  });
  const bd = await alta.crear(DBA, {
    entidad: 'base_datos',
    datos: { nombre: 'BD HU-14', proyectoId: otro.id, activo: true, respaldos: [] },
  });
  return { proyecto, otro, app: app.id, api: api.id, bd: bd.id };
}

const aplicacion = (proyectoId: number, extra: Partial<AltaAplicacionInput> = {}) => ({
  entidad: 'aplicacion' as const,
  datos: { nombre: 'Nueva app HU-14', proyectoId, activo: true, ...extra } as AltaAplicacionInput,
});
const api = (proyectoId: number, extra: Partial<AltaApiInput> = {}) => ({
  entidad: 'api' as const,
  datos: { nombre: 'Nueva API HU-14', proyectoId, activo: true, ...extra } as AltaApiInput,
});

const relaciones = (tx: Tx, origenId: number) =>
  tx.servicio_relacion.findMany({ where: { origen_id: origenId }, orderBy: { destino_id: 'asc' } });

describe('the alta with relations', () => {
  it('an aplicacion consumes aplicaciones and APIs and queries bases de datos, in the same save', async () => {
    await conServicios(async ({ alta }, tx) => {
      const s = await base(tx, alta);
      const { id } = await alta.crear(
        DBA,
        aplicacion(s.proyecto.id, { consume: [s.app, s.api], consulta: [s.bd] }),
      );
      expect((await relaciones(tx, id)).map((r) => r.destino_id)).toEqual(
        [s.app, s.api, s.bd].sort((a, b) => a - b),
      );
      const cambio = await tx.$queryRaw<{ cambio_id: string }[]>`
        SELECT cambio_id::text FROM historial_cambios
         WHERE (tabla = 'servicio' AND registro_id = ${id})
            OR (tabla = 'servicio_relacion' AND registro_id IN
                (SELECT id FROM servicio_relacion WHERE origen_id = ${id}))`;
      expect(cambio).toHaveLength(4); // the servicio and its three relations
      expect(new Set(cambio.map((c) => c.cambio_id)).size).toBe(1);
    });
  });

  it('an API does the same, and one without relations creates none', async () => {
    await conServicios(async ({ alta }, tx) => {
      const s = await base(tx, alta);
      const con = await alta.crear(DBA, api(s.proyecto.id, { consume: [s.api], consulta: [s.bd] }));
      expect(await relaciones(tx, con.id)).toHaveLength(2);
      const sin = await alta.crear(DBA, api(s.proyecto.id, { nombre: 'Sin relaciones HU-14' }));
      expect(await relaciones(tx, sin.id)).toEqual([]);
      const vacia = await alta.crear(
        DBA,
        api(s.proyecto.id, { nombre: 'Listas vacías HU-14', consume: [], consulta: [] }),
      );
      expect(await relaciones(tx, vacia.id)).toEqual([]);
    });
  });

  it('a destination of the wrong type is refused under its field, and nothing is created', async () => {
    await conServicios(async ({ alta }, tx) => {
      const s = await base(tx, alta);
      expect(
        (await refused(alta.crear(DBA, aplicacion(s.proyecto.id, { consume: [s.bd] })))).fields,
      ).toEqual({ consume: 'Elige aplicaciones o APIs que existan.' });
      expect(
        (await refused(alta.crear(DBA, api(s.proyecto.id, { consulta: [s.app] })))).fields,
      ).toEqual({ consulta: 'Elige bases de datos que existan.' });
    });
  });

  it('one that does not exist is refused', async () => {
    await conServicios(async ({ alta }, tx) => {
      const s = await base(tx, alta);
      const { status, fields } = await refused(
        alta.crear(DBA, aplicacion(s.proyecto.id, { consume: [s.app, 2_000_000_000] })),
      );
      expect(status).toBe(400);
      expect(fields).toEqual({ consume: 'Elige aplicaciones o APIs que existan.' });
    });
  });

  it('one that is eliminated is refused, and one that is inactive is accepted', async () => {
    await conServicios(async ({ alta }, tx) => {
      const s = await base(tx, alta);
      await tx.servicio.update({ where: { id: s.app }, data: { estado: 'inactivo' } });
      const { id } = await alta.crear(DBA, aplicacion(s.proyecto.id, { consume: [s.app] }));
      expect((await relaciones(tx, id)).map((r) => r.destino_id)).toEqual([s.app]);
      await tx.servicio.update({ where: { id: s.api }, data: { eliminado_en: new Date() } });
      expect(
        (
          await refused(
            alta.crear(DBA, aplicacion(s.proyecto.id, { nombre: 'Otra HU-14', consume: [s.api] })),
          )
        ).fields,
      ).toEqual({ consume: 'Elige aplicaciones o APIs que existan.' });
    });
  });

  it('a failed alta leaves no servicio and no relation', async () => {
    await conServicios(async ({ alta }, tx) => {
      const s = await base(tx, alta);
      const antes = await tx.servicio_relacion.count();
      await refused(
        alta.crear(DBA, aplicacion(s.proyecto.id, { consume: [s.app], consulta: [s.api] })),
      );
      expect(await tx.servicio_relacion.count()).toBe(antes);
    });
  });

  it('the programador is refused by the database itself', async () => {
    await conServicios(async ({ alta }, tx) => {
      const s = await base(tx, alta);
      const error = await alta
        .crear(actor('programador'), aplicacion(s.proyecto.id, { consume: [s.app] }))
        .then(
          () => undefined,
          (e: unknown) => e,
        );
      expect(error).toBeDefined();
      expect(databaseError(error).message).toMatch(/permission denied/i);
    });
  });
});

describe('the detail in both directions', () => {
  it('an aplicacion says what it consumes and queries, and who consumes it; a base says who queries it', async () => {
    await conServicios(async ({ alta, detalle }, tx) => {
      const s = await base(tx, alta);
      const a = await alta.crear(
        DBA,
        aplicacion(s.proyecto.id, { nombre: 'A HU-14', consume: [s.api], consulta: [s.bd] }),
      );
      const b = await alta.crear(
        DBA,
        api(s.proyecto.id, { nombre: 'B HU-14', consume: [a.id], consulta: [s.bd] }),
      );
      const deA = await detalle.get(DBA, 'aplicacion', a.id);
      expect(deA.relaciones['consume']!.registros).toEqual([
        { entidad: 'api', id: s.api, nombre: 'API HU-14 · Proyecto HU-14', eliminado: false },
      ]);
      expect(deA.relaciones['consulta']!.registros).toEqual([
        {
          entidad: 'base_datos',
          id: s.bd,
          nombre: 'BD HU-14 · Otro proyecto HU-14',
          eliminado: false,
        },
      ]);
      expect(deA.relaciones['consumida_por']!.registros).toEqual([
        { entidad: 'api', id: b.id, nombre: 'B HU-14 · Proyecto HU-14', eliminado: false },
      ]);
      const deBd = await detalle.get(DBA, 'base_datos', s.bd);
      expect(deBd.relaciones['consultada_por']!.registros.map((r) => r.id)).toEqual([a.id, b.id]);
      expect(deBd.relaciones['consultada_por']!.total).toBe(2);
      expect(Object.keys(deBd.relaciones).sort()).toEqual([
        'consultada_por',
        'proyecto',
        'servidor_virtual',
      ]);
      const deApi = await detalle.get(DBA, 'api', s.api);
      expect(deApi.relaciones['consumida_por']!.registros.map((r) => r.id)).toEqual([a.id]);
    });
  });

  it('two services with the same name in different projects can be told apart by the link', async () => {
    await conServicios(async ({ alta, detalle }, tx) => {
      const s = await base(tx, alta);
      const gemela = await alta.crear(DBA, {
        entidad: 'aplicacion',
        datos: { nombre: 'App HU-14', proyectoId: s.otro.id, activo: true },
      });
      const { id } = await alta.crear(
        DBA,
        aplicacion(s.proyecto.id, { consume: [s.app, gemela.id] }),
      );
      const nombres = (await detalle.get(DBA, 'aplicacion', id)).relaciones[
        'consume'
      ]!.registros.map((r) => r.nombre);
      expect(nombres.sort()).toEqual([
        'App HU-14 · Otro proyecto HU-14',
        'App HU-14 · Proyecto HU-14',
      ]);
    });
  });

  it('an end that is eliminated hides the relation in both directions, and restoring it brings it back', async () => {
    await conServicios(async ({ alta, detalle }, tx) => {
      const s = await base(tx, alta);
      const a = await alta.crear(
        DBA,
        aplicacion(s.proyecto.id, { consume: [s.api], consulta: [s.bd] }),
      );
      await tx.servicio.update({ where: { id: s.api }, data: { eliminado_en: new Date() } });
      expect((await detalle.get(DBA, 'aplicacion', a.id)).relaciones['consume']!.total).toBe(0);
      expect((await detalle.get(DBA, 'base_datos', s.bd)).relaciones['consultada_por']!.total).toBe(
        1,
      );
      await tx.servicio.update({ where: { id: s.bd }, data: { eliminado_en: new Date() } });
      expect((await detalle.get(DBA, 'aplicacion', a.id)).relaciones['consulta']!.total).toBe(0);
      // the rows were not deleted
      expect(await relaciones(tx, a.id)).toHaveLength(2);
      // the origin that is eliminated hides what it points to, from the destination
      const eliminacion = new EliminacionLogicaService(transactionOver(tx));
      await eliminacion.restaurar(ADMIN, 'servicio', s.bd, 'Prueba');
      await tx.servicio.update({ where: { id: a.id }, data: { eliminado_en: new Date() } });
      expect((await detalle.get(DBA, 'base_datos', s.bd)).relaciones['consultada_por']!.total).toBe(
        0,
      );
      expect((await detalle.get(DBA, 'aplicacion', a.id)).relaciones['consulta']!.total).toBe(0);
      await eliminacion.restaurar(ADMIN, 'servicio', a.id, 'Prueba');
      expect((await detalle.get(DBA, 'base_datos', s.bd)).relaciones['consultada_por']!.total).toBe(
        1,
      );
    });
  });

  it('a servicio can consume one that consumes it back', async () => {
    await conServicios(async ({ alta, detalle }, tx) => {
      const s = await base(tx, alta);
      await actAs(tx, 'rol_administrador', 1);
      await tx.servicio_relacion.create({ data: { origen_id: s.app, destino_id: s.api } });
      await tx.servicio_relacion.create({ data: { origen_id: s.api, destino_id: s.app } });
      expect((await detalle.get(DBA, 'aplicacion', s.app)).relaciones['consume']!.total).toBe(1);
      expect((await detalle.get(DBA, 'aplicacion', s.app)).relaciones['consumida_por']!.total).toBe(
        1,
      );
    });
  });
});

describe('what the database refuses', () => {
  it('a base de datos is never the origin, and a servicio does not relate to itself', async () => {
    await conServicios(async ({ alta }, tx) => {
      const s = await base(tx, alta);
      await actAs(tx, 'rol_administrador', 1);
      await tx.$executeRaw`SAVEPOINT uno`;
      const deBd = await tx.servicio_relacion
        .create({ data: { origen_id: s.bd, destino_id: s.app } })
        .then(
          () => undefined,
          (e: unknown) => e,
        );
      expect(databaseError(deBd).message).toMatch(/no consume ni consulta/);
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT uno`;
      const consigo = await tx.servicio_relacion
        .create({ data: { origen_id: s.app, destino_id: s.app } })
        .then(
          () => undefined,
          (e: unknown) => e,
        );
      expect(databaseError(consigo).message).toMatch(/ck_servicio_relacion_distintos/);
    });
  });
});

describe('replacing the relations (the base of the editing)', () => {
  it('writes only what changes and the history shows the additions and the removals', async () => {
    await conServicios(async ({ alta }, tx) => {
      const s = await base(tx, alta);
      const a = await alta.crear(DBA, aplicacion(s.proyecto.id, { consume: [s.app, s.api] }));
      const servicio = new ServicioService(transactionOver(tx));
      await servicio.reemplazarRelaciones(contextOf(DBA), a.id, [s.api, s.bd]);
      expect((await relaciones(tx, a.id)).map((r) => r.destino_id)).toEqual(
        [s.api, s.bd].sort((x, y) => x - y),
      );
      const acciones = await tx.$queryRaw<{ accion: string }[]>`
        SELECT accion::text FROM historial_cambios
         WHERE tabla = 'servicio_relacion' AND valor_anterior LIKE ${`%"destino_id": ${s.app}%`}`;
      expect(acciones.map((x) => x.accion)).toEqual(['eliminar']);
    });
  });
});

describe('the suggestions to choose them', () => {
  const DBA_CTX = { rol: 'rol_dba', usuarioId: 1 } as const;
  const PROGRAMADOR_CTX = { rol: 'rol_programador', usuarioId: 1 } as const;

  it('say each servicio with its proyecto, only of the type that fits, and without the eliminated', async () => {
    await conServicios(async ({ alta, sugerencias }, tx) => {
      const s = await base(tx, alta);
      const baja = await alta.crear(DBA, api(s.proyecto.id, { nombre: 'Baja HU-14' }));
      await tx.servicio.update({ where: { id: baja.id }, data: { eliminado_en: new Date() } });
      const consumibles = await sugerencias.sugerir(DBA_CTX, 'trabajador', {
        entidad: 'servicio_consumible',
        texto: 'hu-14',
        limite: 8,
      });
      expect(consumibles.map((c) => c.valor).sort()).toEqual([
        'API HU-14 · Proyecto HU-14',
        'App HU-14 · Proyecto HU-14',
      ]);
      const bases = await sugerencias.sugerir(DBA_CTX, 'trabajador', {
        entidad: 'base_datos',
        texto: 'bd',
        limite: 8,
      });
      expect(bases).toEqual([
        expect.objectContaining({ id: s.bd, valor: 'BD HU-14 · Otro proyecto HU-14' }),
      ]);
    });
  });

  it('are searched by the name, not by the proyecto', async () => {
    await conServicios(async ({ alta, sugerencias }, tx) => {
      await base(tx, alta);
      const porProyecto = await sugerencias.sugerir(DBA_CTX, 'trabajador', {
        entidad: 'servicio_consumible',
        texto: 'Otro proyecto',
        limite: 8,
      });
      expect(porProyecto).toEqual([]);
    });
  });

  it('are not asked as «parecido»: they are a choice', async () => {
    await conServicios(async ({ alta, sugerencias }, tx) => {
      await base(tx, alta);
      const parecido = await sugerencias.parecido(DBA_CTX, 'trabajador', {
        entidad: 'servicio_consumible',
        texto: 'App HU-14',
        limite: 8,
      });
      expect(parecido).toEqual({ exacto: null, similares: [] });
    });
  });

  it('are refused to the programador', async () => {
    await conServicios(async ({ sugerencias }) => {
      for (const entidad of ['servicio_consumible', 'base_datos'] as const) {
        await expect(
          sugerencias.sugerir(PROGRAMADOR_CTX, 'programador', { entidad, texto: 'a', limite: 8 }),
        ).rejects.toThrow();
      }
    });
  });
});
