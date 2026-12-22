// Editing a record of the infrastructure (HU-49, D-131) with the real database and its real roles: what the form is
// given, what a save changes, that the state is not touched, that a record that changed meanwhile or is eliminated is
// refused, and what the history says. Every test ends in ROLLBACK; `now()` is the same inside one transaction, so the
// «somebody saved first» case is tried with a moment that is not the one of the record (the real concurrency is in
// edicion-api.spec.ts).
import { afterAll, describe, expect, it } from 'vitest';
import type { AltaInput } from '../src/inventario/alta/alta.dto.js';
import type { SessionUser } from '../src/auth/session.service.js';
import { FieldsException } from '../src/errors/fields.exception.js';
import { AltaService } from '../src/inventario/alta/alta.service.js';
import { EdicionService } from '../src/inventario/edicion/edicion.service.js';
import { EliminacionLogicaService } from '../src/inventario/eliminacion-logica.service.js';
import { HistorialService } from '../src/inventario/historial/historial.service.js';
import { EstadoService } from '../src/inventario/estado/estado.service.js';
import { apoyos, TIPOS } from './utils/alta-tipos.ts';
import { closeDatabase, inRollback, transactionOver, type Tx } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;
const actor = (rol: SessionUser['rol']): SessionUser => ({ usuarioId: 1, rol }) as SessionUser;
const DBA = actor('trabajador');
const VIEJO = '2020-01-01T00:00:00.000Z';

const conServicios = <T>(
  fn: (
    s: { alta: AltaService; edicion: EdicionService; estado: EstadoService },
    tx: Tx,
  ) => Promise<T>,
) =>
  inRollback(ADMIN, async (tx) => {
    const database = transactionOver(tx);
    return fn(
      {
        alta: new AltaService(database),
        edicion: new EdicionService(database),
        estado: new EstadoService(database),
      },
      tx,
    );
  });

/** Aplicación and API are rows of `servicio`: their history and their deletion are there. */
const tablaDe = (entidad: string) =>
  entidad === 'aplicacion' || entidad === 'api' || entidad === 'base_datos' ? 'servicio' : entidad;

const historial = (tx: Tx, entidad: string, id: number) => {
  const tabla = tablaDe(entidad);
  return tx.$queryRaw<{ campo: string | null; accion: string; cambio_id: string }[]>`
    SELECT campo, accion::text AS accion, cambio_id::text AS cambio_id
      FROM historial_cambios
     WHERE tabla = ${tabla} AND registro_id = ${id} AND accion = 'editar' ORDER BY id`;
};

const refused = async (promise: Promise<unknown>) => {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(FieldsException);
  return (error as FieldsException).fields;
};

/** Creates a record of each of the five types and gives the edit that changes its main fields. */
const CASOS = TIPOS.filter((t) =>
  [
    'red',
    'vlan',
    'ip',
    'host_fisico',
    'servidor_virtual',
    'proyecto',
    'aplicacion',
    'api',
    'base_datos',
  ].includes(t.entidad),
);
const EDITADOS: Record<string, (a: Awaited<ReturnType<typeof apoyos>>) => AltaInput['datos']> = {
  red: (a) => ({
    nombre: 'Red editada HU-49',
    forti: { id: a.forti.id },
    descripcion: 'Descripción nueva',
    segmentoCidr: '10.49.0.0/16',
    notas: 'Nota nueva',
    activo: true,
  }),
  vlan: (a) => ({
    nombre: 'VLAN editada HU-49',
    forti: { id: a.forti.id },
    redId: a.redId,
    puertaEnlace: '10.49.0.1',
    notas: 'Nota nueva',
    activo: true,
  }),
  ip: (a) => ({
    direccion: '10.49.1.20',
    vlanId: a.vlanId,
    nombre: 'Nombre nuevo',
    tipoAsignacion: { id: a.tipo.id },
    notas: 'Nota nueva',
    activo: true,
  }),
  host_fisico: () => ({
    nombre: 'host-editado.hu49.test',
    descripcion: 'Descripción nueva',
    ubicacion: 'Rack 4',
    notas: 'Nota nueva',
    activo: true,
  }),
  proyecto: (a) => ({
    nombre: 'Proyecto editado HU-49',
    dependencia: { id: a.dependenciaId },
    area: { nombre: 'Área nueva HU-49' },
    descripcion: 'Descripción nueva',
    notas: 'Nota nueva',
    activo: true,
  }),
  aplicacion: (a) => ({
    nombre: 'App editada HU-49',
    proyectoId: a.proyectoId,
    lenguajeFramework: 'Node.js',
    esPropia: true,
    hostFqdn: 'app.hu49.test',
    criticidad: { nombre: 'Crítica HU-49' },
    notas: 'Nota nueva',
    activo: true,
  }),
  api: (a) => ({
    nombre: 'API editada HU-49',
    proyectoId: a.proyectoId,
    versionApi: 'v2',
    estilo: { nombre: 'REST HU-49' },
    notas: 'Nota nueva',
    activo: true,
  }),
  base_datos: (a) => ({
    nombre: 'BD editada HU-49',
    proyectoId: a.proyectoId,
    motor: 'PostgreSQL',
    version: '16',
    puerto: '5432',
    enContenedor: true,
    usuarioBd: 'app_hu49',
    estadoRespaldo: { nombre: 'Sí HU-49' },
    respaldos: [],
    notas: 'Nota nueva',
    activo: true,
  }),
  servidor_virtual: (a) => ({
    nombre: 'vm-editada-hu49',
    hostFisicoId: a.hostId,
    cpu: 8,
    memoriaGb: 16.5,
    migrarNube: true,
    convertirContenedor: false,
    sistemaOperativo: { nombre: 'Linux HU-49' },
    notas: 'Nota nueva',
    activo: true,
  }),
};

describe.each(CASOS)('editing $nombre', (tipo) => {
  it('the form is given the values of the record, with what is chosen as {id, valor} and the moment of its last save', async () => {
    await conServicios(async ({ alta, edicion }, tx) => {
      const a = await apoyos(alta, tx);
      const { id } = await alta.crear(DBA, tipo.alta(a, { activo: true, notas: 'Una nota' }));
      const lectura = await edicion.leer(DBA, tipo.entidad as 'red', id);
      expect(lectura).toMatchObject({ entidad: tipo.entidad, id });
      expect(lectura.actualizadoEn).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
      expect(lectura.valores['notas']).toBe('Una nota');
      expect(lectura.valores['nombre'] ?? lectura.valores['direccion']).toBeTruthy();
    });
  });

  it('saves the new values, keeps the state, and the history has one save with only what changed', async () => {
    await conServicios(async ({ alta, edicion }, tx) => {
      const a = await apoyos(alta, tx);
      const { id } = await alta.crear(DBA, tipo.alta(a, { activo: false, notas: 'Una nota' }));
      const { actualizadoEn } = await edicion.leer(DBA, tipo.entidad as 'red', id);
      const datos = EDITADOS[tipo.entidad]!(a);
      expect(
        await alta.editar(DBA, id, { entidad: tipo.entidad, datos } as AltaInput, actualizadoEn),
      ).toEqual({ id });
      const leido = await tipo.leer(tx, id);
      expect(leido).toEqual({ estado: 'inactivo', notas: 'Nota nueva' }); // the state is not touched
      const cambios = await historial(tx, tipo.entidad, id);
      expect(cambios.length).toBeGreaterThan(0);
      expect(new Set(cambios.map((c) => c.cambio_id)).size).toBe(1);
      expect(cambios.map((c) => c.campo)).toContain('notas');
      expect(cambios.map((c) => c.campo)).not.toContain('estado');
    });
  });

  it('a form that is older than the last save is refused, and nothing is written', async () => {
    await conServicios(async ({ alta }, tx) => {
      const a = await apoyos(alta, tx);
      const { id } = await alta.crear(DBA, tipo.alta(a, { activo: true }));
      await expect(
        alta.editar(
          DBA,
          id,
          { entidad: tipo.entidad, datos: EDITADOS[tipo.entidad]!(a) } as AltaInput,
          VIEJO,
        ),
      ).rejects.toMatchObject({ kind: 'version_desactualizada' });
      expect((await tipo.leer(tx, id))?.notas).toBeNull();
    });
  });

  it('a deleted one cannot be read to edit or saved, and one that does not exist is not found', async () => {
    await conServicios(async ({ alta, edicion }, tx) => {
      const a = await apoyos(alta, tx);
      const { id } = await alta.crear(DBA, tipo.alta(a, { activo: true }));
      const { actualizadoEn } = await edicion.leer(DBA, tipo.entidad as 'red', id);
      await new EliminacionLogicaService(transactionOver(tx)).eliminar(
        ADMIN,
        tablaDe(tipo.entidad) as 'red',
        id,
      );
      await expect(edicion.leer(DBA, tipo.entidad as 'red', id)).rejects.toMatchObject({
        kind: 'registro_eliminado',
      });
      await expect(
        alta.editar(
          DBA,
          id,
          { entidad: tipo.entidad, datos: EDITADOS[tipo.entidad]!(a) } as AltaInput,
          actualizadoEn,
        ),
      ).rejects.toMatchObject({ kind: 'registro_eliminado' });
      await expect(edicion.leer(DBA, tipo.entidad as 'red', 2_000_000_000)).rejects.toMatchObject({
        name: 'RegistroNotFoundError',
      });
    });
  });

  it('the programador is refused by the database itself', async () => {
    await conServicios(async ({ alta, edicion }, tx) => {
      const a = await apoyos(alta, tx);
      const { id } = await alta.crear(DBA, tipo.alta(a, { activo: true }));
      const lectura = edicion.leer(actor('programador'), tipo.entidad as 'red', id);
      await expect(lectura).rejects.toBeDefined();
    });
  });
});

describe('what each type checks when it is saved', () => {
  it('a name that another record has is a 409 under its field, and the own name is not a repeat', async () => {
    await conServicios(async ({ alta, edicion }, tx) => {
      const a = await apoyos(alta, tx);
      const red = TIPOS.find((t) => t.entidad === 'red')!;
      const { id } = await alta.crear(DBA, red.alta(a, { activo: true }));
      const { actualizadoEn } = await edicion.leer(DBA, 'red', id);
      // The same name that it already has is fine
      await alta.editar(
        DBA,
        id,
        {
          entidad: 'red',
          datos: { nombre: 'Red HU-44.1', forti: { id: a.forti.id }, activo: true },
        },
        actualizadoEn,
      );
      // The name of the red that the apoyos made is another record
      expect(
        await refused(
          alta.editar(
            DBA,
            id,
            {
              entidad: 'red',
              datos: { nombre: 'Red base HU-44.1', forti: { id: a.forti.id }, activo: true },
            },
            actualizadoEn,
          ),
        ),
      ).toEqual({ nombre: expect.stringContaining('Ya existe') });
    });
  });

  it('the IP of an equipment can be kept, changed, taken off, and not taken from another', async () => {
    await conServicios(async ({ alta, edicion }, tx) => {
      const a = await apoyos(alta, tx);
      const tipoHost =
        (await tx.tipo_asignacion_ip.findFirst({ where: { nombre: 'Host físico' } })) ??
        (await tx.tipo_asignacion_ip.create({ data: { nombre: 'Host físico' } }));
      const ip = async (direccion: string) =>
        (
          await alta.crear(DBA, {
            entidad: 'ip',
            datos: {
              direccion,
              vlanId: a.vlanId,
              tipoAsignacion: { id: tipoHost.id },
              activo: true,
            },
          })
        ).id;
      const [ip1, ip2] = [await ip('10.49.5.1'), await ip('10.49.5.2')];
      const { id: host } = await alta.crear(DBA, {
        entidad: 'host_fisico',
        datos: { nombre: 'host-ip.hu49.test', ipId: ip1, activo: true },
      });
      const { id: otro } = await alta.crear(DBA, {
        entidad: 'host_fisico',
        datos: { nombre: 'host-otro.hu49.test', ipId: ip2, activo: true },
      });
      const guardar = async (ipId?: number) => {
        const { actualizadoEn } = await edicion.leer(DBA, 'host_fisico', host);
        return alta.editar(
          DBA,
          host,
          {
            entidad: 'host_fisico',
            datos: {
              nombre: 'host-ip.hu49.test',
              ...(ipId !== undefined && { ipId }),
              activo: true,
            },
          },
          actualizadoEn,
        );
      };
      await guardar(ip1); // keeps its own IP
      expect((await tx.host_fisico.findUnique({ where: { id: host } }))?.ip_id).toBe(ip1);
      await guardar(); // takes it off
      expect((await tx.host_fisico.findUnique({ where: { id: host } }))?.ip_id).toBeNull();
      await guardar(ip1); // and puts it back
      expect((await edicion.leer(DBA, 'host_fisico', host)).valores['ipId']).toEqual({
        id: ip1,
        valor: '10.49.5.1',
      });
      // The IP of the other host is not free
      expect(await refused(guardar(ip2))).toEqual({
        ipId: 'Esa IP ya está asignada a otro host físico.',
      });
      expect((await tx.host_fisico.findUnique({ where: { id: otro } }))?.ip_id).toBe(ip2);
    });
  });

  it('the type of an IP that an equipment has cannot be changed', async () => {
    await conServicios(async ({ alta, edicion }, tx) => {
      const a = await apoyos(alta, tx);
      const tipoHost =
        (await tx.tipo_asignacion_ip.findFirst({ where: { nombre: 'Host físico' } })) ??
        (await tx.tipo_asignacion_ip.create({ data: { nombre: 'Host físico' } }));
      const { id: ipId } = await alta.crear(DBA, {
        entidad: 'ip',
        datos: {
          direccion: '10.49.6.1',
          vlanId: a.vlanId,
          tipoAsignacion: { id: tipoHost.id },
          activo: true,
        },
      });
      await alta.crear(DBA, {
        entidad: 'host_fisico',
        datos: { nombre: 'host-tipo.hu49.test', ipId, activo: true },
      });
      const { actualizadoEn } = await edicion.leer(DBA, 'ip', ipId);
      expect(
        await refused(
          alta.editar(
            DBA,
            ipId,
            {
              entidad: 'ip',
              datos: {
                direccion: '10.49.6.1',
                vlanId: a.vlanId,
                tipoAsignacion: { id: a.tipo.id },
                activo: true,
              },
            },
            actualizadoEn,
          ),
        ),
      ).toEqual({
        tipoAsignacion:
          'Esta IP está asignada a un equipo: quítala de ahí antes de cambiar su tipo.',
      });
    });
  });

  it('a new value of a catalog that is written is added in the same save, with the same cambio_id', async () => {
    await conServicios(async ({ alta, edicion }, tx) => {
      const a = await apoyos(alta, tx);
      const vm = TIPOS.find((t) => t.entidad === 'servidor_virtual')!;
      const { id } = await alta.crear(DBA, vm.alta(a, { activo: true }));
      const { actualizadoEn } = await edicion.leer(DBA, 'servidor_virtual', id);
      await alta.editar(
        DBA,
        id,
        { entidad: 'servidor_virtual', datos: EDITADOS['servidor_virtual']!(a) } as AltaInput,
        actualizadoEn,
      );
      expect(
        (await edicion.leer(DBA, 'servidor_virtual', id)).valores['sistemaOperativo'],
      ).toMatchObject({
        valor: 'Linux HU-49',
      });
      const nuevo = await tx.sistema_operativo.findFirst({ where: { nombre: 'Linux HU-49' } });
      expect(nuevo).not.toBeNull();
    });
  });

  it('what is left out of the form is left empty in the record', async () => {
    await conServicios(async ({ alta, edicion }, tx) => {
      const a = await apoyos(alta, tx);
      const { id } = await alta.crear(DBA, {
        entidad: 'host_fisico',
        datos: {
          nombre: 'host-vacio.hu49.test',
          descripcion: 'algo',
          ubicacion: 'Rack 1',
          notas: 'n',
          activo: true,
        },
      });
      const { actualizadoEn } = await edicion.leer(DBA, 'host_fisico', id);
      await alta.editar(
        DBA,
        id,
        { entidad: 'host_fisico', datos: { nombre: 'host-vacio.hu49.test', activo: true } },
        actualizadoEn,
      );
      expect(await tx.host_fisico.findUnique({ where: { id } })).toMatchObject({
        descripcion: null,
        ubicacion: null,
        notas: null,
      });
      void a;
    });
  });
});

describe('editing a servicio and its relations', () => {
  const crear = async (service: AltaService, a: Awaited<ReturnType<typeof apoyos>>) => {
    const app = (nombre: string, extra: object = {}) =>
      service.crear(DBA, {
        entidad: 'aplicacion',
        datos: { nombre, proyectoId: a.proyectoId, activo: true, ...extra },
      } as AltaInput);
    const api = (nombre: string) =>
      service.crear(DBA, {
        entidad: 'api',
        datos: { nombre, proyectoId: a.proyectoId, activo: true },
      } as AltaInput);
    const bd = (nombre: string) =>
      service.crear(DBA, {
        entidad: 'base_datos',
        datos: { nombre, proyectoId: a.proyectoId, respaldos: [], activo: true },
      } as AltaInput);
    return { app, api, bd };
  };
  const editar = async (
    s: { alta: AltaService; edicion: EdicionService },
    entidad: 'aplicacion' | 'api',
    id: number,
    datos: object,
  ) => {
    const { actualizadoEn } = await s.edicion.leer(DBA, entidad, id);
    return s.alta.editar(
      DBA,
      id,
      { entidad, datos: { activo: true, ...datos } } as AltaInput,
      actualizadoEn,
    );
  };
  const destinos = (tx: Tx, origen: number) =>
    tx.servicio_relacion
      .findMany({ where: { origen_id: origen }, orderBy: { destino_id: 'asc' } })
      .then((filas) => filas.map((f) => f.destino_id));

  it('the form is given what it consumes and queries as lists of {id, valor} with the proyecto', async () => {
    await conServicios(async (s, tx) => {
      const a = await apoyos(s.alta, tx);
      const nuevo = await crear(s.alta, a);
      const { id: otraApi } = await nuevo.api('API de apoyo');
      const { id: bd } = await nuevo.bd('BD de apoyo');
      const { id } = await nuevo.app('Portal', { consume: [otraApi], consulta: [bd] });
      const { valores } = await s.edicion.leer(DBA, 'aplicacion', id);
      expect(valores['consume']).toEqual([
        { id: otraApi, valor: 'API de apoyo · Proyecto base HU-44.1' },
      ]);
      expect(valores['consulta']).toEqual([
        { id: bd, valor: 'BD de apoyo · Proyecto base HU-44.1' },
      ]);
      expect(valores['proyectoId']).toEqual({ id: a.proyectoId, valor: 'Proyecto base HU-44.1' });
    });
  });

  it('the lists replace the relations: the new ones are added, the missing ones removed, and the history shows only those', async () => {
    await conServicios(async (s, tx) => {
      const a = await apoyos(s.alta, tx);
      const nuevo = await crear(s.alta, a);
      const { id: api1 } = await nuevo.api('API uno');
      const { id: api2 } = await nuevo.api('API dos');
      const { id: bd } = await nuevo.bd('BD uno');
      const { id } = await nuevo.app('Portal', { consume: [api1], consulta: [bd] });
      await editar(s, 'aplicacion', id, {
        nombre: 'Portal',
        proyectoId: a.proyectoId,
        consume: [api1, api2],
      });
      expect(await destinos(tx, id)).toEqual([api1, api2]); // the query to bd is gone
      const filas = await tx.$queryRaw<{ accion: string }[]>`
        SELECT accion::text AS accion FROM historial_cambios
         WHERE tabla = 'servicio_relacion'
           AND registro_id IN (SELECT id FROM servicio_relacion WHERE origen_id = ${id})
              OR (tabla = 'servicio_relacion' AND accion = 'eliminar' AND valor_anterior LIKE ${`%"destino_id": ${bd}%`})
         ORDER BY id`;
      expect(filas.map((f) => f.accion).filter((x) => x === 'eliminar')).toHaveLength(1);
      // The ones that stay are not written again: a «crear» only for api1 (alta) and api2 (edit)
      expect(filas.filter((f) => f.accion === 'crear')).toHaveLength(2);
    });
  });

  it('a destination that was eliminated is not shown and is dropped when saving', async () => {
    await conServicios(async (s, tx) => {
      const a = await apoyos(s.alta, tx);
      const nuevo = await crear(s.alta, a);
      const { id: api1 } = await nuevo.api('API uno');
      const { id } = await nuevo.app('Portal', { consume: [api1] });
      await new EliminacionLogicaService(transactionOver(tx)).eliminar(ADMIN, 'servicio', api1);
      expect((await s.edicion.leer(DBA, 'aplicacion', id)).valores['consume']).toEqual([]);
      expect(await destinos(tx, id)).toEqual([api1]); // the row is there...
      await editar(s, 'aplicacion', id, { nombre: 'Portal', proyectoId: a.proyectoId });
      expect(await destinos(tx, id)).toEqual([]); // ...until the save
    });
  });

  it('what is wrong in the relations is refused under its field: the type, the same servicio, and one that does not exist', async () => {
    await conServicios(async (s, tx) => {
      const a = await apoyos(s.alta, tx);
      const nuevo = await crear(s.alta, a);
      const { id: bd } = await nuevo.bd('BD uno');
      const { id } = await nuevo.app('Portal');
      const base = { nombre: 'Portal', proyectoId: a.proyectoId };
      expect(await refused(editar(s, 'aplicacion', id, { ...base, consume: [bd] }))).toEqual({
        consume: 'Elige aplicaciones o APIs que existan.',
      });
      expect(await refused(editar(s, 'aplicacion', id, { ...base, consume: [id] }))).toEqual({
        consume: 'Un servicio no puede relacionarse consigo mismo.',
      });
      expect(
        await refused(editar(s, 'aplicacion', id, { ...base, consulta: [2_000_000_000] })),
      ).toEqual({
        consulta: 'Elige bases de datos que existan.',
      });
    });
  });

  it('two services can consume each other', async () => {
    await conServicios(async (s, tx) => {
      const a = await apoyos(s.alta, tx);
      const nuevo = await crear(s.alta, a);
      const { id: uno } = await nuevo.app('Uno');
      const { id: dos } = await nuevo.app('Dos', { consume: [uno] });
      await editar(s, 'aplicacion', uno, {
        nombre: 'Uno',
        proyectoId: a.proyectoId,
        consume: [dos],
      });
      expect(await destinos(tx, uno)).toEqual([dos]);
      expect(await destinos(tx, dos)).toEqual([uno]);
    });
  });

  it('the proyecto of a servicio cannot be changed', async () => {
    await conServicios(async (s, tx) => {
      const a = await apoyos(s.alta, tx);
      const otro = await tx.proyecto.create({
        data: { nombre: 'Otro proyecto HU-49', dependencia_id: a.dependenciaId },
      });
      const { id } = await (await crear(s.alta, a)).app('Portal');
      expect(
        await refused(editar(s, 'aplicacion', id, { nombre: 'Portal', proyectoId: otro.id })),
      ).toEqual({
        proyectoId: 'El proyecto de un servicio no se puede cambiar.',
      });
    });
  });

  it('an aplicación is not an API: the type has to be the right one, to read and to save', async () => {
    await conServicios(async (s, tx) => {
      const a = await apoyos(s.alta, tx);
      const { id } = await (await crear(s.alta, a)).app('Portal');
      await expect(s.edicion.leer(DBA, 'api', id)).rejects.toMatchObject({
        name: 'RegistroNotFoundError',
      });
      const { actualizadoEn } = await s.edicion.leer(DBA, 'aplicacion', id);
      await expect(
        s.alta.editar(
          DBA,
          id,
          {
            entidad: 'api',
            datos: { nombre: 'X', proyectoId: a.proyectoId, activo: true },
          } as AltaInput,
          actualizadoEn,
        ),
      ).rejects.toMatchObject({ name: 'RegistroNotFoundError' });
    });
  });

  it('the name of another servicio of the same proyecto is a 409 under «nombre», and its own name is not a repeat', async () => {
    await conServicios(async (s, tx) => {
      const a = await apoyos(s.alta, tx);
      const nuevo = await crear(s.alta, a);
      await nuevo.app('Portal');
      const { id } = await nuevo.app('Otro');
      expect(
        await refused(editar(s, 'aplicacion', id, { nombre: 'Portal', proyectoId: a.proyectoId })),
      ).toEqual({ nombre: 'Ya existe una aplicación vigente con ese nombre en ese proyecto.' });
    });
  });
});

describe('editing a proyecto', () => {
  it('can change its dependencia with an area of that dependencia, and the area of another one is refused', async () => {
    await conServicios(async (s, tx) => {
      const a = await apoyos(s.alta, tx);
      const otra = await tx.dependencia.create({ data: { nombre: 'Otra dependencia HU-49' } });
      const areaOtra = await tx.area.create({
        data: { nombre: 'Área de otra', dependencia_id: otra.id },
      });
      const { id } = await s.alta.crear(DBA, {
        entidad: 'proyecto',
        datos: { nombre: 'Proyecto HU-49', dependencia: { id: a.dependenciaId }, activo: true },
      });
      const editar = async (datos: object) => {
        const { actualizadoEn } = await s.edicion.leer(DBA, 'proyecto', id);
        return s.alta.editar(
          DBA,
          id,
          {
            entidad: 'proyecto',
            datos: { nombre: 'Proyecto HU-49', activo: true, ...datos },
          } as AltaInput,
          actualizadoEn,
        );
      };
      expect(
        await refused(editar({ dependencia: { id: a.dependenciaId }, area: { id: areaOtra.id } })),
      ).toEqual({
        area: 'Esa área no es de la dependencia elegida.',
      });
      await editar({ dependencia: { id: otra.id }, area: { id: areaOtra.id } });
      expect((await s.edicion.leer(DBA, 'proyecto', id)).valores).toMatchObject({
        dependencia: { id: otra.id, valor: 'Otra dependencia HU-49' },
        area: { id: areaOtra.id, valor: 'Área de otra' },
      });
      await editar({ dependencia: { id: otra.id } }); // without area: it is left empty
      expect((await s.edicion.leer(DBA, 'proyecto', id)).valores['area']).toBeNull();
    });
  });
});

describe('editing a base de datos and its respaldos', () => {
  const nueva = async (
    s: { alta: AltaService },
    a: Awaited<ReturnType<typeof apoyos>>,
    respaldos: object[] = [],
  ) =>
    (
      await s.alta.crear(DBA, {
        entidad: 'base_datos',
        datos: { nombre: 'BD respaldos', proyectoId: a.proyectoId, respaldos, activo: true },
      } as AltaInput)
    ).id;
  const guardar = async (
    s: { alta: AltaService; edicion: EdicionService },
    a: Awaited<ReturnType<typeof apoyos>>,
    id: number,
    respaldos: object[],
    extra: object = {},
  ) => {
    const { actualizadoEn } = await s.edicion.leer(DBA, 'base_datos', id);
    return s.alta.editar(
      DBA,
      id,
      {
        entidad: 'base_datos',
        datos: {
          nombre: 'BD respaldos',
          proyectoId: a.proyectoId,
          respaldos,
          activo: true,
          ...extra,
        },
      } as AltaInput,
      actualizadoEn,
    );
  };
  const respaldosDe = (tx: Tx, id: number) =>
    tx.respaldo_base_datos.findMany({ where: { base_datos_id: id }, orderBy: { id: 'asc' } });

  it('the form is given its respaldos with their number, and not the ones that were eliminated', async () => {
    await conServicios(async (s, tx) => {
      const a = await apoyos(s.alta, tx);
      const id = await nueva(s, a, [
        { nombre: 'Diario', ruta: '/respaldos' },
        { nombre: 'Semanal' },
      ]);
      const [uno, dos] = await respaldosDe(tx, id);
      await guardar(s, a, id, [{ id: uno!.id, nombre: 'Diario', ruta: '/respaldos' }]);
      const { valores } = await s.edicion.leer(DBA, 'base_datos', id);
      expect(valores['respaldos']).toEqual([
        {
          id: uno!.id,
          nombre: 'Diario',
          ubicacion: null,
          ruta: '/respaldos',
          frecuencia: null,
          notas: null,
        },
      ]);
      expect(
        (await respaldosDe(tx, id)).find((r) => r.id === dos!.id)?.eliminado_en,
      ).not.toBeNull();
    });
  });

  it('updates the one that changed, creates the new one, eliminates the one that was left out, and writes nothing for the one that stays', async () => {
    await conServicios(async (s, tx) => {
      const a = await apoyos(s.alta, tx);
      const id = await nueva(s, a, [{ nombre: 'Uno' }, { nombre: 'Dos' }, { nombre: 'Tres' }]);
      const [uno, dos] = await respaldosDe(tx, id);
      await guardar(s, a, id, [
        { id: uno!.id, nombre: 'Uno' }, // stays
        { id: dos!.id, nombre: 'Dos cambiado', frecuencia: 'Diario' }, // changes
        { nombre: 'Cuatro' }, // new; «Tres» is not sent: it goes away
      ]);
      const filas = await respaldosDe(tx, id);
      expect(filas.map((f) => [f.nombre, f.eliminado_en !== null])).toEqual([
        ['Uno', false],
        ['Dos cambiado', false],
        ['Tres', true],
        ['Cuatro', false],
      ]);
      const historialRespaldos = await tx.$queryRaw<
        { registro_id: number; accion: string; campo: string | null }[]
      >`
        SELECT registro_id, accion::text AS accion, campo FROM historial_cambios
         WHERE tabla = 'respaldo_base_datos' AND registro_id = ANY(${filas.map((f) => f.id)}::int[])
           AND accion <> 'crear' ORDER BY id`;
      expect(historialRespaldos.some((h) => h.registro_id === uno!.id)).toBe(false); // the one that stayed
      expect(
        historialRespaldos
          .filter((h) => h.registro_id === dos!.id)
          .map((h) => h.campo)
          .sort(),
      ).toEqual(['frecuencia', 'nombre']);
      expect(historialRespaldos.filter((h) => h.accion === 'eliminar')).toHaveLength(1);
      // Everything of the save has the same change id
      const cambios = await tx.$queryRaw<{ n: bigint }[]>`
        SELECT count(DISTINCT cambio_id) AS n FROM historial_cambios
         WHERE accion <> 'crear' AND (tabla = 'respaldo_base_datos' AND registro_id = ANY(${filas.map((f) => f.id)}::int[]))`;
      expect(Number(cambios[0]!.n)).toBe(1);
    });
  });

  it('the history of the base de datos shows its respaldos: the one that was added, the one that changed and the one that went away', async () => {
    await conServicios(async (s, tx) => {
      const a = await apoyos(s.alta, tx);
      const id = await nueva(s, a, [{ nombre: 'Uno' }, { nombre: 'Dos' }]);
      const [uno] = await respaldosDe(tx, id);
      await guardar(s, a, id, [
        { id: uno!.id, nombre: 'Uno', ruta: '/nueva/ruta' },
        { nombre: 'Tres' },
      ]);
      const historia = await new HistorialService(transactionOver(tx)).get(
        DBA,
        'base_datos',
        id,
        1,
      );
      // The creation and the edit: two saves, and the edit is one save with the three things that happened
      expect(historia.total).toBe(2);
      const edicion = historia.cambios[0]!;
      expect(edicion.accion).toBe('editar');
      expect(edicion.campos.map((c) => [c.campo, c.anterior, c.nuevo])).toEqual(
        expect.arrayContaining([
          ['Respaldo «Uno» · Ruta', null, '/nueva/ruta'],
          ['Respaldo «Tres»', null, 'Agregado'],
          ['Respaldo «Dos»', 'Vigente', 'Eliminado'],
        ]),
      );
      const creacion = historia.cambios[1]!;
      expect(creacion.accion).toBe('crear');
      expect(creacion.campos).toEqual([]); // the respaldos of the creation are part of it
    });
  });

  it('an empty list eliminates every respaldo, and the order is the one that they have', async () => {
    await conServicios(async (s, tx) => {
      const a = await apoyos(s.alta, tx);
      const id = await nueva(s, a, [{ nombre: 'B' }, { nombre: 'A' }]);
      const { valores } = await s.edicion.leer(DBA, 'base_datos', id);
      expect((valores['respaldos'] as { nombre: string }[]).map((r) => r.nombre)).toEqual([
        'B',
        'A',
      ]);
      await guardar(s, a, id, []);
      expect((await respaldosDe(tx, id)).every((r) => r.eliminado_en !== null)).toBe(true);
      expect((await s.edicion.leer(DBA, 'base_datos', id)).valores['respaldos']).toEqual([]);
    });
  });

  it('a respaldo of another base de datos, one that was eliminated, one repeated and a number that is not valid are refused under their row', async () => {
    await conServicios(async (s, tx) => {
      const a = await apoyos(s.alta, tx);
      const id = await nueva(s, a, [{ nombre: 'Mío' }, { nombre: 'Quitado' }]);
      const otra = await s.alta.crear(DBA, {
        entidad: 'base_datos',
        datos: {
          nombre: 'Otra BD',
          proyectoId: a.proyectoId,
          respaldos: [{ nombre: 'Ajeno' }],
          activo: true,
        },
      } as AltaInput);
      const [mio, quitado] = await respaldosDe(tx, id);
      const [ajeno] = await respaldosDe(tx, otra.id);
      const mensaje = { 'respaldos.1': 'Ese respaldo no es de esta base de datos.' };
      expect(
        await refused(
          guardar(s, a, id, [
            { id: mio!.id, nombre: 'Mío' },
            { id: ajeno!.id, nombre: 'Ajeno' },
          ]),
        ),
      ).toEqual(mensaje);
      expect(
        await refused(
          guardar(s, a, id, [
            { id: mio!.id, nombre: 'Mío' },
            { id: mio!.id, nombre: 'Mío' },
          ]),
        ),
      ).toEqual(mensaje);
      await guardar(s, a, id, [{ id: mio!.id, nombre: 'Mío' }]);
      expect(
        await refused(
          guardar(s, a, id, [
            { id: mio!.id, nombre: 'Mío' },
            { id: quitado!.id, nombre: 'Quitado' },
          ]),
        ),
      ).toEqual(mensaje);
      // Nothing of the base de otra was touched
      expect((await respaldosDe(tx, otra.id))[0]!.eliminado_en).toBeNull();
    });
  });

  it('a respaldo that comes with a number in an alta is refused, and the proyecto does not change', async () => {
    await conServicios(async (s, tx) => {
      const a = await apoyos(s.alta, tx);
      expect(
        await refused(
          s.alta.crear(DBA, {
            entidad: 'base_datos',
            datos: {
              nombre: 'BD',
              proyectoId: a.proyectoId,
              respaldos: [{ id: 5, nombre: 'X' }],
              activo: true,
            },
          } as AltaInput),
        ),
      ).toEqual({ respaldos: 'Un respaldo nuevo no puede traer número.' });
      const id = await nueva(s, a);
      const otro = await tx.proyecto.create({
        data: { nombre: 'Otro proyecto HU-49 BD', dependencia_id: a.dependenciaId },
      });
      expect(await refused(guardar(s, a, id, [], { proyectoId: otro.id }))).toEqual({
        proyectoId: 'El proyecto de un servicio no se puede cambiar.',
      });
    });
  });

  it('the base de datos is not an aplicación: the type has to be the right one', async () => {
    await conServicios(async (s, tx) => {
      const a = await apoyos(s.alta, tx);
      const id = await nueva(s, a);
      await expect(s.edicion.leer(DBA, 'aplicacion', id)).rejects.toMatchObject({
        name: 'RegistroNotFoundError',
      });
    });
  });
});
