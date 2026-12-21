// The alta of an aplicacion and of an API (HU-12, D-126) with the real database and its real roles, and what the
// listing, the detail and the history say of them. Every test builds its data inside a transaction that ends in
// ROLLBACK and asks the services over it. A statement that the database rejects aborts the transaction, so the test that
// provokes one ends with it.
import { NotFoundException } from '@nestjs/common';
import { afterAll, describe, expect, it } from 'vitest';
import type { AltaApiInput, AltaAplicacionInput } from '@inventario/shared';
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

/** A proyecto and a virtual server, the two records that a servicio points to. */
async function base(tx: Tx) {
  await actAs(tx, 'rol_administrador', 1);
  const dependencia = await tx.dependencia.create({ data: { nombre: 'Dependencia HU-12' } });
  const proyecto = await tx.proyecto.create({
    data: { nombre: 'Proyecto HU-12', dependencia_id: dependencia.id },
  });
  const otro = await tx.proyecto.create({
    data: { nombre: 'Otro proyecto HU-12', dependencia_id: dependencia.id },
  });
  const host = await tx.host_fisico.create({ data: { nombre: 'Host HU-12' } });
  const vm = await tx.servidor_virtual.create({
    data: { nombre: 'vm-hu12', host_fisico_id: host.id },
  });
  return { proyecto, otro, vm };
}

const aplicacion = (proyectoId: number, extra: Partial<AltaAplicacionInput> = {}) => ({
  entidad: 'aplicacion' as const,
  datos: { nombre: 'App HU-12', proyectoId, activo: true, ...extra } as AltaAplicacionInput,
});
const api = (proyectoId: number, extra: Partial<AltaApiInput> = {}) => ({
  entidad: 'api' as const,
  datos: { nombre: 'API HU-12', proyectoId, activo: true, ...extra } as AltaApiInput,
});

const historial = (tx: Tx, tabla: string, registroId: number) =>
  tx.$queryRaw<{ accion: string; cambio_id: string; campo: string | null }[]>`
    SELECT accion::text AS accion, cambio_id::text AS cambio_id, campo
      FROM historial_cambios WHERE tabla = ${tabla} AND registro_id = ${registroId} ORDER BY id`;

describe('an aplicacion', () => {
  it('is created with its extension, and the servicio and the extension are one save in the history', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto, vm } = await base(tx);
      const { id } = await alta.crear(
        DBA,
        aplicacion(proyecto.id, {
          servidorVirtualId: vm.id,
          criticidad: { nombre: 'Alta HU-12' },
          despliegue: { nombre: 'Contenedores' },
          tipoComponente: { nombre: 'Fullstack HU-12' },
          arquitectura: { nombre: 'Monolito HU-12' },
          lenguajeFramework: 'Node.js',
          versionLenguaje: '20.1',
          repositorio: 'grupo/repo',
          esPropia: true,
          propietario: 'Ana Pérez',
          hostFqdn: 'app.ejemplo.test',
          notas: 'Revisar',
        }),
      );
      expect(await tx.servicio.findUniqueOrThrow({ where: { id } })).toMatchObject({
        tipo: 'aplicacion',
        nombre: 'App HU-12',
        proyecto_id: proyecto.id,
        servidor_virtual_id: vm.id,
        estado: 'activo',
        notas: 'Revisar',
        eliminado_en: null,
        creado_por_id: 1,
      });
      expect(await tx.aplicacion.findUniqueOrThrow({ where: { servicio_id: id } })).toMatchObject({
        lenguaje_framework: 'Node.js',
        version_lenguaje: '20.1',
        repositorio: 'grupo/repo',
        es_propia: true,
        propietario: 'Ana Pérez',
        host_fqdn: 'app.ejemplo.test',
      });
      const delServicio = await historial(tx, 'servicio', id);
      const deLaExtension = await historial(tx, 'aplicacion', id);
      expect(delServicio[0]).toMatchObject({ accion: 'crear' });
      expect(deLaExtension[0]).toMatchObject({ accion: 'crear' });
      expect(deLaExtension[0]!.cambio_id).toBe(delServicio[0]!.cambio_id);
    });
  });

  it('can be created with only a name and a proyecto, and inactive: the rest stays empty', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto } = await base(tx);
      const { id } = await alta.crear(DBA, aplicacion(proyecto.id, { activo: false }));
      expect(await tx.servicio.findUniqueOrThrow({ where: { id } })).toMatchObject({
        estado: 'inactivo',
        criticidad_id: null,
        servidor_virtual_id: null,
        notas: null,
      });
      expect(await tx.aplicacion.findUniqueOrThrow({ where: { servicio_id: id } })).toMatchObject({
        tipo_componente_id: null,
        arquitectura_id: null,
        despliegue_id: null,
        es_propia: null,
        propietario: null,
        host_fqdn: null,
      });
    });
  });

  it('an «¿es propia?» that is No is kept as No, not as empty', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto } = await base(tx);
      const { id } = await alta.crear(DBA, aplicacion(proyecto.id, { esPropia: false }));
      expect(
        (await tx.aplicacion.findUniqueOrThrow({ where: { servicio_id: id } })).es_propia,
      ).toBe(false);
    });
  });
});

describe('an API', () => {
  it('is created with its extension', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto, vm } = await base(tx);
      const { id } = await alta.crear(
        DBA,
        api(proyecto.id, {
          servidorVirtualId: vm.id,
          estilo: { nombre: 'REST' },
          versionApi: 'v2',
          criticidad: { nombre: 'Media HU-12' },
          despliegue: { nombre: 'Serverless HU-12' },
          lenguajeFramework: 'NestJS',
          propietario: 'Luis Gómez',
        }),
      );
      expect(await tx.servicio.findUniqueOrThrow({ where: { id } })).toMatchObject({
        tipo: 'api',
        proyecto_id: proyecto.id,
        servidor_virtual_id: vm.id,
      });
      const extension = await tx.api.findUniqueOrThrow({ where: { servicio_id: id } });
      expect(extension).toMatchObject({
        version_api: 'v2',
        lenguaje_framework: 'NestJS',
        propietario: 'Luis Gómez',
      });
      expect(extension.estilo_id).not.toBeNull();
    });
  });
});

describe('the values of the catalogs', () => {
  it('names that are typed and do not exist are added in the same save', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto } = await base(tx);
      const { id } = await alta.crear(
        DBA,
        aplicacion(proyecto.id, {
          criticidad: { nombre: 'Crítica HU-12' },
          despliegue: { nombre: 'Híbrido HU-12' },
          tipoComponente: { nombre: 'Batch HU-12' },
          arquitectura: { nombre: 'Hexagonal HU-12' },
        }),
      );
      const servicio = await tx.servicio.findUniqueOrThrow({ where: { id } });
      const extension = await tx.aplicacion.findUniqueOrThrow({ where: { servicio_id: id } });
      const cambio = (await historial(tx, 'servicio', id))[0]!.cambio_id;
      const criticidad = await tx.criticidad.findUniqueOrThrow({
        where: { id: servicio.criticidad_id! },
      });
      expect(criticidad).toMatchObject({ nombre: 'Crítica HU-12', activo: true });
      expect((await historial(tx, 'criticidad', criticidad.id))[0]!.cambio_id).toBe(cambio);
      for (const [tabla, valor] of [
        ['despliegue', extension.despliegue_id],
        ['tipo_componente', extension.tipo_componente_id],
        ['arquitectura', extension.arquitectura_id],
      ] as const) {
        expect((await historial(tx, tabla, valor!))[0]!.cambio_id, tabla).toBe(cambio);
      }
    });
  });

  it('a name that exists, with other capitals, accents or spaces, uses that one: nothing is added', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto } = await base(tx);
      const existente = await tx.criticidad.create({ data: { nombre: 'Crítica HU-12' } });
      const cuantas = await tx.criticidad.count();
      const { id } = await alta.crear(
        DBA,
        aplicacion(proyecto.id, { criticidad: { nombre: ' critica  hu-12 ' } }),
      );
      expect((await tx.servicio.findUniqueOrThrow({ where: { id } })).criticidad_id).toBe(
        existente.id,
      );
      expect(await tx.criticidad.count()).toBe(cuantas);
    });
  });

  it('one that is inactive is not used, by id or by name', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto } = await base(tx);
      const apagada = await tx.criticidad.create({
        data: { nombre: 'Apagada HU-12', activo: false },
      });
      for (const criticidad of [{ id: apagada.id }, { nombre: 'apagada hu-12' }]) {
        const { status, fields } = await refused(
          alta.crear(DBA, aplicacion(proyecto.id, { criticidad })),
        );
        expect(status).toBe(400);
        expect(fields).toEqual({ criticidad: 'Esa criticidad está desactivada.' });
      }
      const estilo = await tx.estilo_api.create({
        data: { nombre: 'Estilo apagado HU-12', activo: false },
      });
      expect(
        (await refused(alta.crear(DBA, api(proyecto.id, { estilo: { id: estilo.id } })))).fields,
      ).toEqual({ estilo: 'Ese estilo está desactivado.' });
    });
  });

  it('an id that does not exist is refused under its field', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto } = await base(tx);
      expect(
        (
          await refused(
            alta.crear(DBA, aplicacion(proyecto.id, { tipoComponente: { id: 2_000_000_000 } })),
          )
        ).fields,
      ).toEqual({ tipoComponente: 'Elige un tipo de componente de la lista.' });
    });
  });
});

describe('the proyecto and the virtual server', () => {
  it('a proyecto that does not exist or is eliminated is refused under «proyectoId»', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto } = await base(tx);
      expect((await refused(alta.crear(DBA, aplicacion(2_000_000_000)))).fields).toEqual({
        proyectoId: 'Elige un proyecto que exista.',
      });
      await tx.proyecto.update({ where: { id: proyecto.id }, data: { eliminado_en: new Date() } });
      expect((await refused(alta.crear(DBA, api(proyecto.id)))).fields).toEqual({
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
            alta.crear(DBA, aplicacion(proyecto.id, { servidorVirtualId: 2_000_000_000 })),
          )
        ).fields,
      ).toEqual({ servidorVirtualId: 'Elige un servidor virtual que exista.' });
      await tx.servidor_virtual.update({
        where: { id: vm.id },
        data: { eliminado_en: new Date() },
      });
      expect(
        (await refused(alta.crear(DBA, api(proyecto.id, { servidorVirtualId: vm.id })))).fields,
      ).toEqual({ servidorVirtualId: 'Elige un servidor virtual que exista.' });
    });
  });

  it('several servicios can be in the same virtual server', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto, vm } = await base(tx);
      await alta.crear(DBA, aplicacion(proyecto.id, { servidorVirtualId: vm.id }));
      await alta.crear(DBA, api(proyecto.id, { servidorVirtualId: vm.id }));
      expect(await tx.servicio.count({ where: { servidor_virtual_id: vm.id } })).toBe(2);
    });
  });
});

describe('the name', () => {
  it('a name that is taken in the same proyecto and type is a 409 under «nombre», with the type in the message', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto } = await base(tx);
      await alta.crear(DBA, aplicacion(proyecto.id, { nombre: 'Portal de Nómina-2' }));
      const app = await refused(
        alta.crear(DBA, aplicacion(proyecto.id, { nombre: ' portal de nomina 2 ' })),
      );
      expect(app.status).toBe(409);
      expect(app.code).toBe('nombre_duplicado');
      expect(app.fields).toEqual({
        nombre: 'Ya existe una aplicación vigente con ese nombre en ese proyecto.',
      });
    });
    await conServicios(async ({ alta }, tx) => {
      const { proyecto } = await base(tx);
      await alta.crear(DBA, api(proyecto.id));
      expect((await refused(alta.crear(DBA, api(proyecto.id)))).fields).toEqual({
        nombre: 'Ya existe una API vigente con ese nombre en ese proyecto.',
      });
    });
  });

  it('the same name in another proyecto, or as another type, is allowed', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto, otro } = await base(tx);
      const una = await alta.crear(DBA, aplicacion(proyecto.id, { nombre: 'Becas' }));
      const enOtro = await alta.crear(DBA, aplicacion(otro.id, { nombre: 'Becas' }));
      const otraClase = await alta.crear(DBA, api(proyecto.id, { nombre: 'Becas' }));
      expect(new Set([una.id, enOtro.id, otraClase.id]).size).toBe(3);
    });
  });

  it('the name of one that was eliminated is free again', async () => {
    await conServicios(async ({ alta }, tx) => {
      const { proyecto } = await base(tx);
      const { id } = await alta.crear(DBA, aplicacion(proyecto.id));
      await tx.servicio.update({ where: { id }, data: { eliminado_en: new Date() } });
      expect((await alta.crear(DBA, aplicacion(proyecto.id))).id).not.toBe(id);
    });
  });
});

describe('the listing', () => {
  it('says each aplicacion with its proyecto, type, deployment, criticidad and virtual server', async () => {
    await conServicios(async ({ alta, listado }, tx) => {
      const { proyecto, vm } = await base(tx);
      const completa = await alta.crear(
        DBA,
        aplicacion(proyecto.id, {
          servidorVirtualId: vm.id,
          criticidad: { nombre: 'Alta HU-12' },
          despliegue: { nombre: 'Contenedores' },
          tipoComponente: { nombre: 'Fullstack HU-12' },
          arquitectura: { nombre: 'Monolito HU-12' },
          lenguajeFramework: 'Node.js',
          esPropia: true,
          propietario: 'Ana',
          hostFqdn: 'app.ejemplo.test',
        }),
      );
      const vacia = await alta.crear(DBA, aplicacion(proyecto.id, { nombre: 'Vacía HU-12' }));
      await alta.crear(DBA, api(proyecto.id, { nombre: 'La API HU-12' }));
      const { filas, total } = await listado.list(DBA, 'aplicacion', { buscar: 'HU-12' });
      expect(total).toBe(2); // the API is not an aplicacion
      expect(filas.find((f) => f.id === completa.id)).toMatchObject({
        nombre: 'App HU-12',
        proyecto: 'Proyecto HU-12',
        tipo_componente: 'Fullstack HU-12',
        despliegue: 'Contenedores',
        criticidad: 'Alta HU-12',
        servidor_virtual: 'vm-hu12',
        estado: 'activo',
        pendientes: [],
      });
      expect(filas.find((f) => f.id === vacia.id)!.pendientes).toEqual([
        'criticidad',
        'tipo_componente',
        'arquitectura',
        'despliegue',
        'lenguaje_framework',
        'es_propia',
        'propietario',
        'host_fqdn',
      ]);
    });
  });

  it('searches and filters by proyecto, type and deployment, and an API is only in its listing', async () => {
    await conServicios(async ({ alta, listado }, tx) => {
      const { proyecto, otro } = await base(tx);
      const a = await alta.crear(
        DBA,
        aplicacion(proyecto.id, {
          despliegue: { nombre: 'Standalone' },
          tipoComponente: { nombre: 'Frontend HU-12' },
        }),
      );
      await alta.crear(DBA, aplicacion(otro.id, { nombre: 'En otro HU-12' }));
      const x = await alta.crear(DBA, api(proyecto.id, { estilo: { nombre: 'SOAP' } }));
      const despliegue = (await tx.aplicacion.findUniqueOrThrow({ where: { servicio_id: a.id } }))
        .despliegue_id!;
      const tipo = (await tx.aplicacion.findUniqueOrThrow({ where: { servicio_id: a.id } }))
        .tipo_componente_id!;
      const ids = async (filtros: Record<string, number>) =>
        (await listado.list(DBA, 'aplicacion', { filtros })).filas.map((f) => f.id);
      expect(await ids({ proyecto_id: proyecto.id })).toEqual([a.id]);
      expect(await ids({ despliegue_id: despliegue, proyecto_id: proyecto.id })).toEqual([a.id]);
      expect(await ids({ tipo_componente_id: tipo })).toEqual([a.id]);
      const porNombre = await listado.list(DBA, 'aplicacion', { buscar: 'frontend hu 12' });
      expect(porNombre.filas.map((f) => f.id)).toEqual([a.id]);
      const apis = await listado.list(DBA, 'api', { buscar: 'API HU-12' });
      expect(apis.filas).toEqual([
        expect.objectContaining({ id: x.id, proyecto: 'Proyecto HU-12', estilo: 'SOAP' }),
      ]);
    });
  });

  it('does not list the eliminated unless they are asked for', async () => {
    await conServicios(async ({ alta, listado }, tx) => {
      const { proyecto } = await base(tx);
      const { id } = await alta.crear(DBA, api(proyecto.id));
      await tx.servicio.update({ where: { id }, data: { eliminado_en: new Date() } });
      expect((await listado.list(DBA, 'api', { buscar: 'API HU-12' })).total).toBe(0);
      const todos = await listado.list(DBA, 'api', { buscar: 'API HU-12', eliminados: 'solo' });
      expect(todos.filas.map((f) => f.id)).toEqual([id]);
    });
  });

  it('an API needs the virtual server only when it is deployed in containers or standalone', async () => {
    await conServicios(async ({ alta, listado }, tx) => {
      const { proyecto, vm } = await base(tx);
      const sinVm = await alta.crear(
        DBA,
        api(proyecto.id, { nombre: 'Sin VM HU-12', despliegue: { nombre: 'Contenedores' } }),
      );
      const conVm = await alta.crear(
        DBA,
        api(proyecto.id, {
          nombre: 'Con VM HU-12',
          despliegue: { nombre: 'Contenedores' },
          servidorVirtualId: vm.id,
        }),
      );
      const serverless = await alta.crear(
        DBA,
        api(proyecto.id, { nombre: 'Serverless HU-12', despliegue: { nombre: 'Serverless' } }),
      );
      const { filas } = await listado.list(DBA, 'api', { buscar: 'HU-12' });
      const pendientes = (id: number) => filas.find((f) => f.id === id)!.pendientes;
      expect(pendientes(sinVm.id)).toContain('servidor_virtual');
      expect(pendientes(conVm.id)).not.toContain('servidor_virtual');
      expect(pendientes(serverless.id)).not.toContain('servidor_virtual');
    });
  });
});

describe('the detail', () => {
  it('says the data and links to its proyecto and its virtual server', async () => {
    await conServicios(async ({ alta, detalle }, tx) => {
      const { proyecto, vm } = await base(tx);
      const { id } = await alta.crear(
        DBA,
        aplicacion(proyecto.id, {
          servidorVirtualId: vm.id,
          criticidad: { nombre: 'Alta HU-12' },
          repositorio: 'grupo/repo',
          esPropia: false,
        }),
      );
      const respuesta = await detalle.get(DBA, 'aplicacion', id);
      expect(respuesta).toMatchObject({
        entidad: 'aplicacion',
        titulo: 'App HU-12',
        estado: 'activo',
        datos: {
          proyecto: 'Proyecto HU-12',
          criticidad: 'Alta HU-12',
          servidor_virtual: 'vm-hu12',
          repositorio: 'grupo/repo',
          es_propia: false,
          propietario: null,
        },
      });
      expect(respuesta.relaciones['proyecto']!.registros).toEqual([
        expect.objectContaining({ entidad: 'proyecto', id: proyecto.id, nombre: 'Proyecto HU-12' }),
      ]);
      expect(respuesta.relaciones['servidor_virtual']!.registros).toEqual([
        expect.objectContaining({ entidad: 'servidor_virtual', id: vm.id, nombre: 'vm-hu12' }),
      ]);
    });
  });

  it('an aplicacion that asks for the detail as an API is a 404', async () => {
    await conServicios(async ({ alta, detalle }, tx) => {
      const { proyecto } = await base(tx);
      const { id } = await alta.crear(DBA, aplicacion(proyecto.id));
      await expect(detalle.get(DBA, 'api', id)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  it('the proyecto and the virtual server list the servicios that hang from them, without the eliminated', async () => {
    await conServicios(async ({ alta, detalle }, tx) => {
      const { proyecto, vm } = await base(tx);
      const app = await alta.crear(
        DBA,
        aplicacion(proyecto.id, { nombre: 'B app HU-12', servidorVirtualId: vm.id }),
      );
      const rest = await alta.crear(
        DBA,
        api(proyecto.id, { nombre: 'A api HU-12', servidorVirtualId: vm.id }),
      );
      const baja = await alta.crear(DBA, api(proyecto.id, { nombre: 'Baja HU-12' }));
      await tx.servicio.update({ where: { id: baja.id }, data: { eliminado_en: new Date() } });
      const esperado = [
        expect.objectContaining({ entidad: 'api', id: rest.id, nombre: 'A api HU-12' }),
        expect.objectContaining({ entidad: 'aplicacion', id: app.id, nombre: 'B app HU-12' }),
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
  it('of an aplicacion is the one of its servicio and its extension, one save for the creation', async () => {
    await conServicios(async ({ alta, historial: servicio }, tx) => {
      const { proyecto } = await base(tx);
      const { id } = await alta.crear(DBA, aplicacion(proyecto.id));
      const { cambios, total } = await servicio.get(DBA, 'aplicacion', id, 1);
      expect(total).toBe(1);
      expect(cambios).toEqual([expect.objectContaining({ accion: 'crear', campos: [] })]);
    });
  });

  it('shows what changed in the servicio and in the extension, and names what a field points to', async () => {
    await conServicios(async ({ alta, historial: servicio }, tx) => {
      const { proyecto, otro, vm } = await base(tx);
      const { id } = await alta.crear(DBA, aplicacion(proyecto.id));
      await actAs(tx, 'rol_administrador', 1);
      await tx.$executeRaw`SELECT set_config('app.cambio_id', gen_random_uuid()::text, true)`;
      await tx.servicio.update({
        where: { id },
        data: { proyecto_id: otro.id, servidor_virtual_id: vm.id },
      });
      await tx.aplicacion.update({ where: { servicio_id: id }, data: { propietario: 'Ana' } });
      const { cambios, total } = await servicio.get(DBA, 'aplicacion', id, 1);
      expect(total).toBe(2);
      const campos = Object.fromEntries(cambios[0]!.campos.map((c) => [c.campo, c.nuevo]));
      expect(campos).toMatchObject({
        proyecto_id: 'Otro proyecto HU-12',
        servidor_virtual_id: 'vm-hu12',
        propietario: 'Ana',
      });
    });
  });

  it('an API does not see the history of an aplicacion: it is a 404', async () => {
    await conServicios(async ({ alta, historial: servicio }, tx) => {
      const { proyecto } = await base(tx);
      const { id } = await alta.crear(DBA, aplicacion(proyecto.id));
      await expect(servicio.get(DBA, 'api', id, 1)).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});

describe('who can create', () => {
  it.each([
    ['aplicacion', aplicacion],
    ['api', api],
  ] as const)(
    'the programador is refused by the database itself when it creates an %s: it has no write on the inventory',
    async (_tipo, armar) => {
      await conServicios(async ({ alta }, tx) => {
        const { proyecto } = await base(tx);
        const error = await alta.crear(actor('programador'), armar(proyecto.id)).then(
          () => undefined,
          (e: unknown) => e,
        );
        expect(error).toBeDefined();
        expect(databaseError(error).message).toMatch(/permission denied/i);
      });
    },
  );
});
