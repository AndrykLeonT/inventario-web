// Creating a solicitud (HU-21.1, D-133, D-134) with the real database and the role of the programador: what is saved,
// what is linked when it already exists, that nothing is created in the inventory, and who cannot. Every test ends in
// ROLLBACK.
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { tomorrowLocal, todayLocal, type NuevaSolicitud } from '@inventario/shared';
import type { SessionUser } from '../src/auth/session.service.js';
import { parseNuevaSolicitud } from '../src/solicitudes/alta/solicitud-alta.dto.js';
import { SolicitudAltaService } from '../src/solicitudes/alta/solicitud-alta.service.js';
import { createUsuario } from './utils/solicitud-fixture.ts';
import { actAs, closeDatabase, inRollback, transactionOver, type Tx } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;

async function apoyos(tx: Tx) {
  const usuarioId = await createUsuario(tx, 'prog_alta', 'programador');
  const dependencia = await tx.dependencia.create({ data: { nombre: 'Dependencia HU-21' } });
  const area = await tx.area.create({
    data: { nombre: 'Área HU-21', dependencia_id: dependencia.id },
  });
  const proyecto = await tx.proyecto.create({
    data: { nombre: 'Proyecto HU-21', dependencia_id: dependencia.id },
    select: { id: true },
  });
  const criticidad = await tx.criticidad.create({ data: { nombre: 'Criticidad HU-21' } });
  const actor = { usuarioId, rol: 'programador' } as SessionUser;
  return {
    actor,
    dependenciaId: dependencia.id,
    areaId: area.id,
    proyectoId: proyecto.id,
    criticidadId: criticidad.id,
  };
}

const conServicio = <T>(
  fn: (service: SolicitudAltaService, a: Awaited<ReturnType<typeof apoyos>>, tx: Tx) => Promise<T>,
) =>
  inRollback(ADMIN, async (tx) => {
    const a = await apoyos(tx);
    const service = new SolicitudAltaService(transactionOver(tx));
    return fn(service, a, tx);
  });

const nueva = (extra: Partial<NuevaSolicitud['datosGenerales']> = {}): NuevaSolicitud => ({
  claveEnvio: randomUUID(),
  datosGenerales: {
    numOficio: 'OF-21',
    dependencia: { texto: 'Una dependencia nueva' },
    responsable: 'Ana',
    proyecto: { texto: 'Un proyecto nuevo' },
    ...extra,
  },
  tarjetas: [{ tipo: 'aplicacion', nombre: 'Portal' }],
});

const leer = async (tx: Tx, id: number) => {
  await actAs(tx, 'rol_administrador', 1);
  return tx.solicitud.findUniqueOrThrow({
    where: { id },
    include: { elemento_solicitado: { orderBy: { id: 'asc' } }, historial_solicitud: true },
  });
};

describe('creating a solicitud', () => {
  it('saves the data, the tarjetas and the event `creada`, with its folio', async () => {
    await conServicio(async (service, a, tx) => {
      const datos = nueva({ fechaOficio: todayLocal(), comentarios: 'Urge' });
      datos.tarjetas = [
        { tipo: 'aplicacion', nombre: 'Portal', criticidadId: a.criticidadId },
        { tipo: 'api', nombre: 'API', versionApi: 'v1', fechaVencimiento: tomorrowLocal() },
        { tipo: 'base_datos', nombre: 'BD', puerto: '5432', restoACargoDelDba: true },
      ];
      const creada = await service.crear(a.actor, datos);
      expect(creada.folio).toMatch(/^SOL-\d{4}-\d+$/);

      const guardada = await leer(tx, creada.id);
      expect(guardada).toMatchObject({
        estado: 'solicitado',
        version: 1,
        creado_por_id: a.actor.usuarioId,
        proyecto_id: null,
        proyecto_nuevo_nombre: 'Un proyecto nuevo',
        dependencia_id: null,
        dependencia_texto: 'Una dependencia nueva',
        comentarios_adicionales: 'Urge',
      });
      expect(guardada.elemento_solicitado.map((t) => [t.tipo, t.datos_solicitados])).toEqual([
        ['aplicacion', { criticidad_id: a.criticidadId }],
        ['api', { version_api: 'v1' }],
        ['base_datos', { puerto: '5432', resto_a_cargo_del_dba: true }],
      ]);
      expect(guardada.elemento_solicitado.every((t) => t.servicio_id === null)).toBe(true);
      expect(guardada.historial_solicitud).toMatchObject([
        { evento: 'creada', estado_nuevo: 'solicitado', usuario_id: a.actor.usuarioId },
      ]);
    });
  });

  it('links what is written exactly as an existing one, and creates nothing', async () => {
    await conServicio(async (service, a, tx) => {
      const antes = await tx.dependencia.count();
      const creada = await service.crear(
        a.actor,
        nueva({
          proyecto: { texto: 'proyecto hu21' },
          dependencia: { texto: 'DEPENDENCIA HU-21' },
          area: { texto: 'area hu-21' },
        }),
      );
      expect(await leer(tx, creada.id)).toMatchObject({
        proyecto_id: a.proyectoId,
        proyecto_nuevo_nombre: null,
        dependencia_id: a.dependenciaId,
        dependencia_texto: null,
        area_id: a.areaId,
        area_texto: null,
      });
      expect(await tx.dependencia.count()).toBe(antes);
    });
  });

  it('refuses a chosen value that is not there, saying which field', async () => {
    await conServicio(async (service, a) => {
      await expect(
        service.crear(a.actor, nueva({ proyecto: { id: 2_000_000_000 } })),
      ).rejects.toMatchObject({ response: expect.anything() });
      const datos = nueva();
      datos.tarjetas = [{ tipo: 'aplicacion', nombre: 'x', criticidadId: 2_000_000_000 }];
      await expect(service.crear(a.actor, datos)).rejects.toThrow();
    });
  });

  it('answers the same solicitud when the same capture is sent again, and saves nothing', async () => {
    await conServicio(async (service, a, tx) => {
      const datos = nueva();
      const primera = await service.crear(a.actor, datos);
      const segunda = await service.crear(a.actor, datos);
      expect(primera.yaExistia).toBe(false);
      expect(segunda).toEqual({ ...primera, yaExistia: true });
      await actAs(tx, 'rol_administrador', 1);
      expect(await tx.solicitud.count({ where: { creado_por_id: a.actor.usuarioId } })).toBe(1);
    });
  });

  it('the database itself refuses the department', async () => {
    await conServicio(async (service) => {
      await expect(
        service.crear({ usuarioId: 1, rol: 'trabajador' } as SessionUser, nueva()),
      ).rejects.toThrow();
    });
  });
});

describe('the body', () => {
  const errores = (body: unknown): Record<string, string> => {
    try {
      parseNuevaSolicitud(body);
    } catch (error) {
      return (error as { fields: Record<string, string> }).fields;
    }
    return {};
  };

  it('asks for the general data and at least one tarjeta', () => {
    expect(Object.keys(errores({}))).toEqual([
      'claveEnvio',
      'numOficio',
      'dependencia',
      'responsable',
      'proyecto',
      'tarjetas',
    ]);
  });

  it('says which tarjeta and which field is wrong, and the date has to be after today', () => {
    expect(
      Object.keys(
        errores({
          ...nueva(),
          tarjetas: [
            { tipo: 'servidor_virtual', nombre: 'vm' },
            { tipo: 'api', nombre: '', fechaVencimiento: todayLocal(), estiloId: 'REST' },
          ],
        }),
      ),
    ).toEqual([
      'tarjetas.0.tipo',
      'tarjetas.1.nombre',
      'tarjetas.1.fechaVencimiento',
      'tarjetas.1.estiloId',
    ]);
  });

  it('only reads the fields of each type', () => {
    const leida = parseNuevaSolicitud({
      ...nueva(),
      tarjetas: [{ tipo: 'api', nombre: 'x', motor: 'PostgreSQL', servicioId: 1 }],
    });
    expect(leida.tarjetas).toEqual([{ tipo: 'api', nombre: 'x' }]);
  });
});
