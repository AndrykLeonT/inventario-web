// The alta of a base de datos with its respaldos (HU-13, D-127) with the real database and its real roles, and what the
// listing, the detail and the history say of it. Every test builds its data inside a transaction that ends in ROLLBACK
// and asks the services over it. A statement that the database rejects aborts the transaction, so the test that
// provokes one ends with it.
import { NotFoundException } from '@nestjs/common';
import { afterAll, describe, expect, it } from 'vitest';
import type { AltaBaseDatosInput } from '@inventario/shared';
import type { SessionUser } from '../src/auth/session.service.js';
import { FieldsException } from '../src/errors/fields.exception.js';
import { AltaService } from '../src/inventario/alta/alta.service.js';
import { DetalleService } from '../src/inventario/detalle/detalle.service.js';
import { HistorialService } from '../src/inventario/historial/historial.service.js';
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

interface Servicios {
  alta: AltaService;
  detalle: DetalleService;
  listado: ListadoService;
  historial: HistorialService;
}

const conServicios = <T>(fn: (s: Servicios, tx: Tx) => Promise<T>) =>
  inRollback(ADMIN, async (tx) => {
    const database = transactionOver(tx);
    return fn(
      {
        alta: new AltaService(database),
        detalle: new DetalleService(database),
        listado: new ListadoService(database),
        historial: new HistorialService(database),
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

/** A proyecto and a virtual server, the two records that a base de datos points to. */
async function base(tx: Tx) {
  await actAs(tx, 'rol_administrador', 1);
  const dependencia = await tx.dependencia.create({ data: { nombre: 'Dependencia HU-13' } });
  const proyecto = await tx.proyecto.create({
    data: { nombre: 'Proyecto HU-13', dependencia_id: dependencia.id },
  });
  const otro = await tx.proyecto.create({
    data: { nombre: 'Otro proyecto HU-13', dependencia_id: dependencia.id },
  });
  const host = await tx.host_fisico.create({ data: { nombre: 'Host HU-13' } });
  const vm = await tx.servidor_virtual.create({
    data: { nombre: 'vm-hu13', host_fisico_id: host.id },
  });
  return { proyecto, otro, vm };
}

const baseDatos = (proyectoId: number, extra: Partial<AltaBaseDatosInput> = {}) => ({
  entidad: 'base_datos' as const,
  datos: {
    nombre: 'BD HU-13',
    proyectoId,
    activo: true,
    respaldos: [],
    ...extra,
  } as AltaBaseDatosInput,
});

const historial = (tx: Tx, tabla: string, registroId: number) =>
  tx.$queryRaw<{ accion: string; cambio_id: string; campo: string | null }[]>`
    SELECT accion::text AS accion, cambio_id::text AS cambio_id, campo
      FROM historial_cambios WHERE tabla = ${tabla} AND registro_id = ${registroId} ORDER BY id`;

describe('a base de datos', () => {
  it('is created with its extension and its respaldos, and all of it is one save in the history', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto, vm } = await base(tx);
      const { id } = await alta.crear(
        DBA,
        baseDatos(proyecto.id, {
          servidorVirtualId: vm.id,
          criticidad: { nombre: 'Alta HU-13' },
          motor: 'PostgreSQL',
          version: '14.9',
          puerto: '5432',
          enContenedor: false,
          rutaServidor: '/var/lib/postgresql/14/main',
          usuarioBd: 'becas_app',
          estadoRespaldo: { nombre: 'Sí' },
          respaldos: [
            {
              nombre: 'becas_diario',
              ubicacion: 'Servidor de respaldos',
              ruta: '/respaldos/becas',
              frecuencia: 'Diario',
              notas: 'A las 02:00 h.',
            },
            { nombre: 'becas_semanal' },
          ],
          notas: 'Revisar',
        }),
      );
      expect(await tx.servicio.findUniqueOrThrow({ where: { id } })).toMatchObject({
        tipo: 'base_datos',
        nombre: 'BD HU-13',
        proyecto_id: proyecto.id,
        servidor_virtual_id: vm.id,
        estado: 'activo',
        notas: 'Revisar',
        eliminado_en: null,
      });
      const extension = await tx.base_datos.findUniqueOrThrow({ where: { servicio_id: id } });
      expect(extension).toMatchObject({
        motor: 'PostgreSQL',
        version: '14.9',
        puerto: '5432',
        en_contenedor: false,
        ruta_servidor: '/var/lib/postgresql/14/main',
        usuario_bd: 'becas_app',
      });
      expect(extension.estado_respaldo_id).not.toBeNull();
      const respaldos = await tx.respaldo_base_datos.findMany({
        where: { base_datos_id: id },
        orderBy: { id: 'asc' },
      });
      expect(respaldos).toHaveLength(2);
      expect(respaldos[0]).toMatchObject({
        nombre: 'becas_diario',
        ubicacion: 'Servidor de respaldos',
        ruta: '/respaldos/becas',
        frecuencia: 'Diario',
        notas: 'A las 02:00 h.',
        eliminado_en: null,
      });
      expect(respaldos[1]).toMatchObject({ nombre: 'becas_semanal', ubicacion: null });
      // One save: the servicio, the extension and each respaldo share the `cambio_id`
      const cambio = (await historial(tx, 'servicio', id))[0]!.cambio_id;
      expect((await historial(tx, 'base_datos', id))[0]!.cambio_id).toBe(cambio);
      for (const r of respaldos) {
        expect((await historial(tx, 'respaldo_base_datos', r.id))[0]!.cambio_id).toBe(cambio);
      }
    });
  });

  it('can be created with only a name and a proyecto, and inactive: the rest stays empty', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto } = await base(tx);
      const { id } = await alta.crear(DBA, baseDatos(proyecto.id, { activo: false }));
      expect(await tx.servicio.findUniqueOrThrow({ where: { id } })).toMatchObject({
        estado: 'inactivo',
        criticidad_id: null,
        servidor_virtual_id: null,
        notas: null,
      });
      expect(await tx.base_datos.findUniqueOrThrow({ where: { servicio_id: id } })).toMatchObject({
        motor: null,
        version: null,
        puerto: null,
        en_contenedor: null,
        ruta_servidor: null,
        usuario_bd: null,
        estado_respaldo_id: null,
      });
      expect(await tx.respaldo_base_datos.count({ where: { base_datos_id: id } })).toBe(0);
    });
  });

  it('«¿en contenedor?» that is No is kept as No, not as empty', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto } = await base(tx);
      const { id } = await alta.crear(DBA, baseDatos(proyecto.id, { enContenedor: false }));
      expect(
        (await tx.base_datos.findUniqueOrThrow({ where: { servicio_id: id } })).en_contenedor,
      ).toBe(false);
    });
  });
});

describe('the state of the respaldo', () => {
  it('one that is typed and does not exist is added in the same save', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto } = await base(tx);
      const { id } = await alta.crear(
        DBA,
        baseDatos(proyecto.id, { estadoRespaldo: { nombre: 'En revisión HU-13' } }),
      );
      const extension = await tx.base_datos.findUniqueOrThrow({ where: { servicio_id: id } });
      const estado = await tx.estado_respaldo.findUniqueOrThrow({
        where: { id: extension.estado_respaldo_id! },
      });
      expect(estado).toMatchObject({ nombre: 'En revisión HU-13', activo: true });
      const cambio = (await historial(tx, 'servicio', id))[0]!.cambio_id;
      expect((await historial(tx, 'estado_respaldo', estado.id))[0]!.cambio_id).toBe(cambio);
    });
  });

  it('one that exists, with other capitals, accents or spaces, uses that one: nothing is added', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto } = await base(tx);
      const existente = await tx.estado_respaldo.findFirstOrThrow({ where: { nombre: 'Sí' } });
      const cuantos = await tx.estado_respaldo.count();
      const { id } = await alta.crear(
        DBA,
        baseDatos(proyecto.id, { estadoRespaldo: { nombre: ' si ' } }),
      );
      expect(
        (await tx.base_datos.findUniqueOrThrow({ where: { servicio_id: id } })).estado_respaldo_id,
      ).toBe(existente.id);
      expect(await tx.estado_respaldo.count()).toBe(cuantos);
    });
  });

  it('one that is inactive is not used, by id or by name', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto } = await base(tx);
      const apagado = await tx.estado_respaldo.create({
        data: { nombre: 'Apagado HU-13', activo: false },
      });
      for (const estadoRespaldo of [{ id: apagado.id }, { nombre: 'apagado hu-13' }]) {
        const { status, fields } = await refused(
          alta.crear(DBA, baseDatos(proyecto.id, { estadoRespaldo })),
        );
        expect(status).toBe(400);
        expect(fields).toEqual({ estadoRespaldo: 'Ese estado de respaldo está desactivado.' });
      }
    });
  });

  it('an id that does not exist is refused under its field', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto } = await base(tx);
      expect(
        (
          await refused(
            alta.crear(DBA, baseDatos(proyecto.id, { estadoRespaldo: { id: 2_000_000_000 } })),
          )
        ).fields,
      ).toEqual({ estadoRespaldo: 'Elige un estado de respaldo de la lista.' });
    });
  });
});

describe('the proyecto and the virtual server', () => {
  it('a proyecto that does not exist or is eliminated is refused under «proyectoId»', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto } = await base(tx);
      expect((await refused(alta.crear(DBA, baseDatos(2_000_000_000)))).fields).toEqual({
        proyectoId: 'Elige un proyecto que exista.',
      });
      await tx.proyecto.update({ where: { id: proyecto.id }, data: { eliminado_en: new Date() } });
      expect((await refused(alta.crear(DBA, baseDatos(proyecto.id)))).fields).toEqual({
        proyectoId: 'Elige un proyecto que exista.',
      });
    });
  });

  it('a virtual server that does not exist or is eliminated is refused under «servidorVirtualId»', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto, vm } = await base(tx);
      expect(
        (
          await refused(
            alta.crear(DBA, baseDatos(proyecto.id, { servidorVirtualId: 2_000_000_000 })),
          )
        ).fields,
      ).toEqual({ servidorVirtualId: 'Elige un servidor virtual que exista.' });
      await tx.servidor_virtual.update({
        where: { id: vm.id },
        data: { eliminado_en: new Date() },
      });
      expect(
        (await refused(alta.crear(DBA, baseDatos(proyecto.id, { servidorVirtualId: vm.id }))))
          .fields,
      ).toEqual({ servidorVirtualId: 'Elige un servidor virtual que exista.' });
    });
  });
});

describe('the name', () => {
  it('a name that is taken in the same proyecto is a 409 under «nombre», with «base de datos» in the message', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto } = await base(tx);
      await alta.crear(DBA, baseDatos(proyecto.id, { nombre: 'Nómina-2' }));
      const repetida = await refused(
        alta.crear(DBA, baseDatos(proyecto.id, { nombre: ' nomina 2 ' })),
      );
      expect(repetida.status).toBe(409);
      expect(repetida.code).toBe('nombre_duplicado');
      expect(repetida.fields).toEqual({
        nombre: 'Ya existe una base de datos vigente con ese nombre en ese proyecto.',
      });
    });
  });

  it('the same name in another proyecto is allowed, and the one of a base eliminated is free again', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto, otro } = await base(tx);
      const una = await alta.crear(DBA, baseDatos(proyecto.id, { nombre: 'Becas' }));
      const enOtro = await alta.crear(DBA, baseDatos(otro.id, { nombre: 'Becas' }));
      expect(enOtro.id).not.toBe(una.id);
      await tx.servicio.update({ where: { id: una.id }, data: { eliminado_en: new Date() } });
      expect((await alta.crear(DBA, baseDatos(proyecto.id, { nombre: 'Becas' }))).id).not.toBe(
        una.id,
      );
    });
  });
});

describe('the listing', () => {
  it('says each base with its proyecto, engine, version, virtual server and state of the respaldo', async () => {
    await conServicios(async ({ alta, listado }, tx) => {
      const { proyecto, vm } = await base(tx);
      const completa = await alta.crear(
        DBA,
        baseDatos(proyecto.id, {
          servidorVirtualId: vm.id,
          criticidad: { nombre: 'Alta HU-13' },
          motor: 'PostgreSQL',
          version: '14.9',
          puerto: '5432',
          enContenedor: true,
          estadoRespaldo: { nombre: 'Sí' },
        }),
      );
      const vacia = await alta.crear(DBA, baseDatos(proyecto.id, { nombre: 'Vacía HU-13' }));
      const { filas, total } = await listado.list(DBA, 'base_datos', { buscar: 'HU-13' });
      expect(total).toBe(2);
      expect(filas.find((f) => f.id === completa.id)).toMatchObject({
        nombre: 'BD HU-13',
        proyecto: 'Proyecto HU-13',
        motor: 'PostgreSQL',
        version: '14.9',
        servidor_virtual: 'vm-hu13',
        estado_respaldo: 'Sí',
        estado: 'activo',
        pendientes: [],
      });
      expect(filas.find((f) => f.id === vacia.id)!.pendientes).toEqual([
        'criticidad',
        'motor',
        'version',
        'en_contenedor',
        'puerto',
        'estado_respaldo',
      ]);
    });
  });

  it('searches by engine and by user, filters by proyecto and state of the respaldo, and leaves out the aplicaciones', async () => {
    await conServicios(async ({ alta, listado }, tx) => {
      const { proyecto, otro } = await base(tx);
      const a = await alta.crear(
        DBA,
        baseDatos(proyecto.id, {
          nombre: 'A HU-13',
          motor: 'MySQL',
          usuarioBd: 'usuario_unico',
          estadoRespaldo: { nombre: 'Próximo a respaldar' },
        }),
      );
      await alta.crear(DBA, baseDatos(otro.id, { nombre: 'B HU-13', motor: 'SQL Server' }));
      const app = await tx.servicio.create({
        data: { tipo: 'aplicacion', nombre: 'App HU-13', proyecto_id: proyecto.id },
      });
      await tx.aplicacion.create({ data: { servicio_id: app.id } });
      const estado = (await tx.base_datos.findUniqueOrThrow({ where: { servicio_id: a.id } }))
        .estado_respaldo_id!;
      const ids = async (consulta: Parameters<ListadoService['list']>[2]) =>
        (await listado.list(DBA, 'base_datos', consulta)).filas.map((f) => f.id);
      expect(await ids({ buscar: 'mysql' })).toEqual([a.id]);
      expect(await ids({ buscar: 'usuario unico' })).toEqual([a.id]);
      expect(await ids({ filtros: { proyecto_id: proyecto.id } })).toEqual([a.id]);
      expect(await ids({ filtros: { estado_respaldo_id: estado } })).toEqual([a.id]);
      expect((await listado.list(DBA, 'base_datos', { buscar: 'HU-13' })).total).toBe(2);
    });
  });

  it('does not list the eliminated unless they are asked for', async () => {
    await conServicios(async ({ alta, listado }, tx) => {
      const { proyecto } = await base(tx);
      const { id } = await alta.crear(DBA, baseDatos(proyecto.id));
      await tx.servicio.update({ where: { id }, data: { eliminado_en: new Date() } });
      expect((await listado.list(DBA, 'base_datos', { buscar: 'BD HU-13' })).total).toBe(0);
      const todos = await listado.list(DBA, 'base_datos', {
        buscar: 'BD HU-13',
        eliminados: 'solo',
      });
      expect(todos.filas.map((f) => f.id)).toEqual([id]);
    });
  });
});

describe('the detail', () => {
  it('says the data, links to its proyecto and virtual server, and lists its respaldos', async () => {
    await conServicios(async ({ alta, detalle }, tx) => {
      const { proyecto, vm } = await base(tx);
      const { id } = await alta.crear(
        DBA,
        baseDatos(proyecto.id, {
          servidorVirtualId: vm.id,
          motor: 'PostgreSQL',
          usuarioBd: 'becas_app',
          enContenedor: false,
          estadoRespaldo: { nombre: 'Sí' },
          respaldos: [
            { nombre: 'zeta', ruta: '/z' },
            { nombre: 'Alfa', ubicacion: 'Servidor', frecuencia: 'Diario', notas: 'Nota' },
          ],
        }),
      );
      const respuesta = await detalle.get(DBA, 'base_datos', id);
      expect(respuesta).toMatchObject({
        entidad: 'base_datos',
        titulo: 'BD HU-13',
        estado: 'activo',
        datos: {
          proyecto: 'Proyecto HU-13',
          motor: 'PostgreSQL',
          usuario_bd: 'becas_app',
          en_contenedor: false,
          estado_respaldo: 'Sí',
          servidor_virtual: 'vm-hu13',
          puerto: null,
        },
      });
      expect(respuesta.relaciones['proyecto']!.registros).toEqual([
        expect.objectContaining({ entidad: 'proyecto', id: proyecto.id }),
      ]);
      expect(respuesta.relaciones['servidor_virtual']!.registros).toEqual([
        expect.objectContaining({ entidad: 'servidor_virtual', id: vm.id }),
      ]);
      // by name, without regard to capitals
      expect(respuesta.respaldos).toEqual([
        expect.objectContaining({
          nombre: 'Alfa',
          ubicacion: 'Servidor',
          ruta: null,
          frecuencia: 'Diario',
          notas: 'Nota',
        }),
        expect.objectContaining({ nombre: 'zeta', ruta: '/z' }),
      ]);
    });
  });

  it('does not list a respaldo that was eliminated, and a base without respaldos says an empty list', async () => {
    await conServicios(async ({ alta, detalle }, tx) => {
      const { proyecto } = await base(tx);
      const { id } = await alta.crear(
        DBA,
        baseDatos(proyecto.id, { respaldos: [{ nombre: 'Uno' }, { nombre: 'Dos' }] }),
      );
      const uno = await tx.respaldo_base_datos.findFirstOrThrow({
        where: { base_datos_id: id, nombre: 'Uno' },
      });
      await tx.respaldo_base_datos.update({
        where: { id: uno.id },
        data: { eliminado_en: new Date() },
      });
      expect((await detalle.get(DBA, 'base_datos', id)).respaldos).toEqual([
        expect.objectContaining({ nombre: 'Dos' }),
      ]);
      const sin = await alta.crear(DBA, baseDatos(proyecto.id, { nombre: 'Sin respaldos' }));
      expect((await detalle.get(DBA, 'base_datos', sin.id)).respaldos).toEqual([]);
    });
  });

  it('only a base de datos has «respaldos» in its detail, and one asked as another kind is a 404', async () => {
    await conServicios(async ({ alta, detalle }, tx) => {
      const { proyecto } = await base(tx);
      const { id } = await alta.crear(DBA, baseDatos(proyecto.id));
      await expect(detalle.get(DBA, 'aplicacion', id)).rejects.toBeInstanceOf(NotFoundException);
      expect('respaldos' in (await detalle.get(DBA, 'proyecto', proyecto.id))).toBe(false);
    });
  });

  it('the proyecto and the virtual server list their bases de datos with their other servicios', async () => {
    await conServicios(async ({ alta, detalle }, tx) => {
      const { proyecto, vm } = await base(tx);
      const bd = await alta.crear(
        DBA,
        baseDatos(proyecto.id, { nombre: 'B bd HU-13', servidorVirtualId: vm.id }),
      );
      const app = await tx.servicio.create({
        data: {
          tipo: 'aplicacion',
          nombre: 'A app HU-13',
          proyecto_id: proyecto.id,
          servidor_virtual_id: vm.id,
        },
      });
      await tx.aplicacion.create({ data: { servicio_id: app.id } });
      const baja = await alta.crear(DBA, baseDatos(proyecto.id, { nombre: 'Baja HU-13' }));
      await tx.servicio.update({ where: { id: baja.id }, data: { eliminado_en: new Date() } });
      const esperado = [
        expect.objectContaining({ entidad: 'aplicacion', id: app.id }),
        expect.objectContaining({ entidad: 'base_datos', id: bd.id, nombre: 'B bd HU-13' }),
      ];
      expect(
        (await detalle.get(DBA, 'proyecto', proyecto.id)).relaciones['servicios']!.registros,
      ).toEqual(esperado);
      expect(
        (await detalle.get(DBA, 'servidor_virtual', vm.id)).relaciones['servicios']!.registros,
      ).toEqual(esperado);
    });
  });
});

describe('the history', () => {
  it('of a base is the one of its servicio and its extension, one save for the creation', async () => {
    await conServicios(async ({ alta, historial: servicio }, tx) => {
      const { proyecto } = await base(tx);
      const { id } = await alta.crear(
        DBA,
        baseDatos(proyecto.id, { respaldos: [{ nombre: 'X' }] }),
      );
      const { cambios, total } = await servicio.get(DBA, 'base_datos', id, 1);
      expect(total).toBe(1);
      expect(cambios).toEqual([expect.objectContaining({ accion: 'crear', campos: [] })]);
    });
  });

  it('shows what changed in the servicio and in the extension, and names what a field points to', async () => {
    await conServicios(async ({ alta, historial: servicio }, tx) => {
      const { proyecto, otro, vm } = await base(tx);
      const { id } = await alta.crear(DBA, baseDatos(proyecto.id));
      const si = await tx.estado_respaldo.findFirstOrThrow({ where: { nombre: 'Sí' } });
      await actAs(tx, 'rol_administrador', 1);
      await tx.$executeRaw`SELECT set_config('app.cambio_id', gen_random_uuid()::text, true)`;
      await tx.servicio.update({
        where: { id },
        data: { proyecto_id: otro.id, servidor_virtual_id: vm.id },
      });
      await tx.base_datos.update({
        where: { servicio_id: id },
        data: { motor: 'MySQL', estado_respaldo_id: si.id },
      });
      const { cambios, total } = await servicio.get(DBA, 'base_datos', id, 1);
      expect(total).toBe(2);
      const campos = Object.fromEntries(cambios[0]!.campos.map((c) => [c.campo, c.nuevo]));
      expect(campos).toMatchObject({
        proyecto_id: 'Otro proyecto HU-13',
        servidor_virtual_id: 'vm-hu13',
        motor: 'MySQL',
        estado_respaldo_id: 'Sí',
      });
    });
  });

  it('a base does not see the history of an aplicacion: it is a 404', async () => {
    await conServicios(async ({ alta, historial: servicio }, tx) => {
      const { proyecto } = await base(tx);
      const { id } = await alta.crear(DBA, baseDatos(proyecto.id));
      await expect(servicio.get(DBA, 'aplicacion', id, 1)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});

describe('who can create', () => {
  it('the programador is refused by the database itself: it has no write on the inventory', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto } = await base(tx);
      const error = await alta.crear(actor('programador'), baseDatos(proyecto.id)).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect(error).toBeDefined();
      expect(databaseError(error).message).toMatch(/permission denied/i);
    });
  });
});
