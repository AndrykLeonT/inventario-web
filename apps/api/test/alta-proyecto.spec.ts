// The alta of a proyecto (HU-11, D-125) with the real database and its real roles, and what the listing and the detail
// say of it. Every test builds its data inside a transaction that ends in ROLLBACK and asks the services over it. A
// statement that the database rejects aborts the transaction, so the test that provokes one ends with it.
import { afterAll, describe, expect, it } from 'vitest';
import type { AltaProyectoInput } from '@inventario/shared';
import type { SessionUser } from '../src/auth/session.service.js';
import { FieldsException } from '../src/errors/fields.exception.js';
import { AltaService } from '../src/inventario/alta/alta.service.js';
import { DetalleService } from '../src/inventario/detalle/detalle.service.js';
import { ListadoService } from '../src/listados/listado.service.js';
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
    servicios: { alta: AltaService; detalle: DetalleService; listado: ListadoService },
    tx: Tx,
  ) => Promise<T>,
) =>
  inRollback(ADMIN, async (tx) => {
    const database = transactionOver(tx);
    return fn(
      {
        alta: new AltaService(database),
        detalle: new DetalleService(database),
        listado: new ListadoService(database),
      },
      tx,
    );
  });

/** What a failed alta says: the status, the code and the message of each field. */
async function refused(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(FieldsException);
  const { code, fields } = error as FieldsException;
  return { status: (error as FieldsException).getStatus(), code, fields };
}

const proyecto = (
  dependencia: AltaProyectoInput['dependencia'],
  extra: Partial<AltaProyectoInput> = {},
) => ({
  entidad: 'proyecto' as const,
  datos: { nombre: 'Proyecto HU-11', dependencia, activo: true, ...extra } as AltaProyectoInput,
});

/** A dependencia with one area, and another dependencia with its own area. */
async function base(tx: Tx) {
  await actAs(tx, 'rol_administrador', 1);
  const dependencia = await tx.dependencia.create({ data: { nombre: 'Dependencia HU-11' } });
  const area = await tx.area.create({
    data: { nombre: 'Área HU-11', dependencia_id: dependencia.id },
  });
  const otra = await tx.dependencia.create({ data: { nombre: 'Otra dependencia HU-11' } });
  const areaOtra = await tx.area.create({
    data: { nombre: 'Área ajena HU-11', dependencia_id: otra.id },
  });
  return { dependencia, area, otra, areaOtra };
}

const historial = (tx: Tx, tabla: string, registroId: number) =>
  tx.$queryRaw<{ accion: string; cambio_id: string; usuario_id: number }[]>`
    SELECT accion::text AS accion, cambio_id::text AS cambio_id, usuario_id
      FROM historial_cambios WHERE tabla = ${tabla} AND registro_id = ${registroId} ORDER BY id`;

describe('a proyecto', () => {
  it('is created with its dependencia and area, and the history says who made it', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { dependencia, area } = await base(tx);
      const { id } = await alta.crear(
        DBA,
        proyecto(
          { id: dependencia.id },
          { area: { id: area.id }, descripcion: 'Gestión de becas', notas: 'Revisar' },
        ),
      );
      expect(await tx.proyecto.findUniqueOrThrow({ where: { id } })).toMatchObject({
        nombre: 'Proyecto HU-11',
        descripcion: 'Gestión de becas',
        dependencia_id: dependencia.id,
        area_id: area.id,
        estado: 'activo',
        notas: 'Revisar',
        solicitud_origen_id: null,
        eliminado_en: null,
        creado_por_id: 1,
      });
      expect(await historial(tx, 'proyecto', id)).toEqual([
        expect.objectContaining({ accion: 'crear', usuario_id: 1 }),
      ]);
    });
  });

  it('can be created inactive and without area, description or notes, which stay empty', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { dependencia } = await base(tx);
      const { id } = await alta.crear(DBA, proyecto({ id: dependencia.id }, { activo: false }));
      expect(await tx.proyecto.findUniqueOrThrow({ where: { id } })).toMatchObject({
        estado: 'inactivo',
        area_id: null,
        descripcion: null,
        notas: null,
      });
    });
  });

  it('the administrador can too', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { dependencia } = await base(tx);
      expect(
        (await alta.crear(actor('administrador'), proyecto({ id: dependencia.id }))).id,
      ).toBeGreaterThan(0);
    });
  });
});

describe('the dependencia and the area', () => {
  it('ones that are typed and do not exist are added in the same save, the area under its dependencia', async () => {
    await conServicios(async ({ alta }, tx) => {
      await actAs(tx, 'rol_administrador', 1);
      const { id } = await alta.crear(
        DBA,
        proyecto(
          { nombre: 'Secretaría nueva HU-11' },
          { area: { nombre: 'Dirección nueva HU-11' } },
        ),
      );
      const creado = await tx.proyecto.findUniqueOrThrow({ where: { id } });
      const dependencia = await tx.dependencia.findUniqueOrThrow({
        where: { id: creado.dependencia_id },
      });
      const area = await tx.area.findUniqueOrThrow({ where: { id: creado.area_id! } });
      expect(dependencia).toMatchObject({ nombre: 'Secretaría nueva HU-11', activo: true });
      expect(area).toMatchObject({
        nombre: 'Dirección nueva HU-11',
        dependencia_id: dependencia.id,
      });
      // the three are one save in the history
      const cambio = (await historial(tx, 'proyecto', id))[0]!.cambio_id;
      expect((await historial(tx, 'dependencia', dependencia.id))[0]!.cambio_id).toBe(cambio);
      expect((await historial(tx, 'area', area.id))[0]!.cambio_id).toBe(cambio);
    });
  });

  it('a new area under a dependencia that exists is added under that one', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { dependencia } = await base(tx);
      const { id } = await alta.crear(
        DBA,
        proyecto({ id: dependencia.id }, { area: { nombre: 'Coordinación nueva HU-11' } }),
      );
      const creado = await tx.proyecto.findUniqueOrThrow({ where: { id } });
      expect(
        (await tx.area.findUniqueOrThrow({ where: { id: creado.area_id! } })).dependencia_id,
      ).toBe(dependencia.id);
    });
  });

  it('a name that exists, with other capitals, accents or spaces, uses that one: nothing is added', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { dependencia, area } = await base(tx);
      const dependencias = await tx.dependencia.count();
      const areas = await tx.area.count();
      const { id } = await alta.crear(
        DBA,
        proyecto({ nombre: ' dependencia  hu-11 ' }, { area: { nombre: 'AREA hu-11' } }),
      );
      const creado = await tx.proyecto.findUniqueOrThrow({ where: { id } });
      expect(creado).toMatchObject({ dependencia_id: dependencia.id, area_id: area.id });
      expect(await tx.dependencia.count()).toBe(dependencias);
      expect(await tx.area.count()).toBe(areas);
    });
  });

  it('the same area name in another dependencia is another area', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { otra, area } = await base(tx);
      const { id } = await alta.crear(
        DBA,
        proyecto({ id: otra.id }, { area: { nombre: 'Área HU-11' } }),
      );
      const creado = await tx.proyecto.findUniqueOrThrow({ where: { id } });
      expect(creado.area_id).not.toBe(area.id);
      expect(
        (await tx.area.findUniqueOrThrow({ where: { id: creado.area_id! } })).dependencia_id,
      ).toBe(otra.id);
    });
  });

  it('an area of another dependencia is refused under «area»', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { dependencia, areaOtra } = await base(tx);
      const { status, fields } = await refused(
        alta.crear(DBA, proyecto({ id: dependencia.id }, { area: { id: areaOtra.id } })),
      );
      expect(status).toBe(400);
      expect(fields).toEqual({ area: 'Esa área no es de la dependencia elegida.' });
    });
  });

  it('an id that does not exist is refused', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { dependencia } = await base(tx);
      expect((await refused(alta.crear(DBA, proyecto({ id: 2_000_000_000 })))).fields).toEqual({
        dependencia: 'Elige una dependencia de la lista.',
      });
      expect(
        (
          await refused(
            alta.crear(DBA, proyecto({ id: dependencia.id }, { area: { id: 2_000_000_000 } })),
          )
        ).fields,
      ).toEqual({ area: 'Elige un área de la lista.' });
    });
  });

  it('ones that are inactive are not used, by id or by name', async () => {
    await conServicios(async ({ alta }, tx) => {
      await actAs(tx, 'rol_administrador', 1);
      const apagada = await tx.dependencia.create({
        data: { nombre: 'Apagada HU-11', activo: false },
      });
      for (const dependencia of [{ id: apagada.id }, { nombre: 'apagada hu-11' }]) {
        const { status, fields } = await refused(alta.crear(DBA, proyecto(dependencia)));
        expect(status).toBe(400);
        expect(fields).toEqual({ dependencia: 'Esa dependencia está desactivada.' });
      }
      const viva = await tx.dependencia.create({ data: { nombre: 'Viva HU-11' } });
      const areaApagada = await tx.area.create({
        data: { nombre: 'Área apagada HU-11', dependencia_id: viva.id, activo: false },
      });
      for (const area of [{ id: areaApagada.id }, { nombre: 'área apagada hu-11' }]) {
        const { fields } = await refused(alta.crear(DBA, proyecto({ id: viva.id }, { area })));
        expect(fields).toEqual({ area: 'Esa área está desactivada.' });
      }
    });
  });
});

describe('the name', () => {
  it('a name already taken is a 409 under «nombre», even with other capitals, accents, spaces or hyphens', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { dependencia } = await base(tx);
      await alta.crear(DBA, proyecto({ id: dependencia.id }, { nombre: 'Sistema de Nómina-2' }));
      const { status, code, fields } = await refused(
        alta.crear(DBA, proyecto({ id: dependencia.id }, { nombre: ' sistema de nomina 2 ' })),
      );
      expect(status).toBe(409);
      expect(code).toBe('nombre_duplicado');
      expect(fields).toEqual({ nombre: 'Ya existe un proyecto vigente con ese nombre.' });
    });
  });

  it('the name of one that was eliminated is free again', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { dependencia } = await base(tx);
      const { id } = await alta.crear(DBA, proyecto({ id: dependencia.id }));
      await tx.proyecto.update({ where: { id }, data: { eliminado_en: new Date() } });
      expect((await alta.crear(DBA, proyecto({ id: dependencia.id }))).id).not.toBe(id);
    });
  });
});

describe('the listing of the proyectos', () => {
  it('says the dependencia, the area and how many services and solicitudes each one has', async () => {
    await conServicios(async ({ alta, listado }, tx) => {
      const { dependencia, area } = await base(tx);
      const { id } = await alta.crear(
        DBA,
        proyecto({ id: dependencia.id }, { area: { id: area.id } }),
      );
      const sinArea = await alta.crear(
        DBA,
        proyecto({ id: dependencia.id }, { nombre: 'Sin área HU-11' }),
      );
      const servicio = await tx.servicio.create({
        data: { tipo: 'aplicacion', nombre: 'App HU-11', proyecto_id: id },
      });
      await tx.aplicacion.create({ data: { servicio_id: servicio.id } });
      // the service left the role of the DBA; only a programador creates a solicitud (the administrador has no INSERT on it)
      await actAs(tx, 'rol_administrador', 1);
      const programador = await tx.usuario.create({
        data: {
          nombre_completo: 'Programador HU-11',
          usuario: 'prog_hu11',
          contrasena_hash: 'hash-de-prueba',
          rol: 'programador',
        },
        select: { id: true },
      });
      await actAs(tx, 'rol_programador', programador.id);
      await tx.solicitud.create({
        data: { num_oficio: 'OF-HU11', proyecto_id: id, dependencia_texto: 'D', responsable: 'R' },
        select: { id: true },
      });
      await actAs(tx, 'rol_administrador', 1);
      const { filas } = await listado.list(DBA, 'proyecto', { buscar: 'HU-11' });
      expect(filas).toEqual([
        expect.objectContaining({
          id,
          nombre: 'Proyecto HU-11',
          dependencia: 'Dependencia HU-11',
          area: 'Área HU-11',
          servicios: 1,
          solicitudes: 1,
          estado: 'activo',
          pendientes: [],
        }),
        expect.objectContaining({
          id: sinArea.id,
          area: null,
          servicios: 0,
          solicitudes: 0,
          pendientes: ['area'],
        }),
      ]);
    });
  });

  it('searches by dependencia and area without regard to accents, and filters by both', async () => {
    await conServicios(async ({ alta, listado }, tx) => {
      const { dependencia, area, otra } = await base(tx);
      const a = await alta.crear(DBA, proyecto({ id: dependencia.id }, { area: { id: area.id } }));
      await alta.crear(DBA, proyecto({ id: otra.id }, { nombre: 'Otro HU-11' }));
      const porArea = await listado.list(DBA, 'proyecto', { buscar: 'area hu 11' });
      expect(porArea.filas.map((f) => f.id)).toEqual([a.id]);
      const porDependencia = await listado.list(DBA, 'proyecto', {
        filtros: { dependencia_id: dependencia.id },
      });
      expect(porDependencia.filas.map((f) => f.id)).toEqual([a.id]);
      const porAreaId = await listado.list(DBA, 'proyecto', { filtros: { area_id: area.id } });
      expect(porAreaId.filas.map((f) => f.id)).toEqual([a.id]);
    });
  });

  it('does not count the services that were eliminated', async () => {
    await conServicios(async ({ alta, listado }, tx) => {
      const { dependencia } = await base(tx);
      const { id } = await alta.crear(DBA, proyecto({ id: dependencia.id }));
      const servicio = await tx.servicio.create({
        data: { tipo: 'api', nombre: 'API HU-11', proyecto_id: id },
      });
      await tx.api.create({ data: { servicio_id: servicio.id } });
      await tx.servicio.update({ where: { id: servicio.id }, data: { eliminado_en: new Date() } });
      const { filas } = await listado.list(DBA, 'proyecto', { buscar: 'Proyecto HU-11' });
      expect(filas[0]).toMatchObject({ servicios: 0 });
    });
  });
});

describe('the detail of a proyecto', () => {
  it('says its data, its dependencia and area, who made it and what is missing', async () => {
    await conServicios(async ({ alta, detalle }, tx) => {
      const { dependencia } = await base(tx);
      const { id } = await alta.crear(
        DBA,
        proyecto({ id: dependencia.id }, { descripcion: 'Becas', notas: 'Revisar' }),
      );
      expect(await detalle.get(DBA, 'proyecto', id)).toMatchObject({
        entidad: 'proyecto',
        id,
        titulo: 'Proyecto HU-11',
        estado: 'activo',
        eliminado: false,
        datos: {
          nombre: 'Proyecto HU-11',
          descripcion: 'Becas',
          dependencia: 'Dependencia HU-11',
          area: null,
          fecha_vencimiento: null,
        },
        pendientes: ['area'],
        relaciones: {},
        notas: 'Revisar',
      });
    });
  });
});

describe('who can create', () => {
  it('the programador is refused by the database itself: it has no write on the inventory', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { dependencia } = await base(tx);
      const error = await alta.crear(actor('programador'), proyecto({ id: dependencia.id })).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect(error).toBeDefined();
      expect(databaseError(error).message).toMatch(/permission denied/i);
    });
  });
});
