// Editing my solicitud (HU-24, D-139) with the real database and the role of the programador: what changes, what is
// left as it was, the locks and the version. Ends in ROLLBACK.
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import type { CambiosSolicitud, EdicionSolicitud } from '@inventario/shared';
import type { SessionUser } from '../src/auth/session.service.js';
import { SolicitudAltaService } from '../src/solicitudes/alta/solicitud-alta.service.js';
import { parseCambiosSolicitud } from '../src/solicitudes/edicion/solicitud-edicion.dto.js';
import { parseCancelacion } from '../src/solicitudes/cancelacion/solicitud-cancelacion.dto.js';
import { SolicitudCancelacionService } from '../src/solicitudes/cancelacion/solicitud-cancelacion.service.js';
import { SolicitudEdicionService } from '../src/solicitudes/edicion/solicitud-edicion.service.js';
import { SolicitudService } from '../src/solicitudes/solicitud.service.js';
import { createUsuario } from './utils/solicitud-fixture.ts';
import { actAs, closeDatabase, inRollback, transactionOver, type Tx } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;

/** The body that the screen sends when nothing was touched. */
const sinCambios = (e: EdicionSolicitud): CambiosSolicitud => {
  const valor = (v: { id: number | null; nombre: string }) =>
    v.id === null ? { texto: v.nombre } : { id: v.id };
  return {
    version: e.version,
    datosGenerales: {
      numOficio: e.numOficio,
      ...(e.fechaOficio && { fechaOficio: e.fechaOficio }),
      dependencia: valor(e.dependencia),
      ...(e.area && { area: valor(e.area) }),
      responsable: e.responsable,
      proyecto: valor(e.proyecto),
      ...(e.comentarios && { comentarios: e.comentarios }),
    },
    tarjetas: e.tarjetas.map((t) => ({ ...t, creada: undefined })),
  };
};

async function preparar(tx: Tx) {
  const usuarioId = await createUsuario(tx, 'prog_hu24', 'programador');
  const actor = { usuarioId, rol: 'programador' } as SessionUser;
  const criticidad = await tx.criticidad.create({ data: { nombre: 'Criticidad HU-24' } });
  const { id } = await new SolicitudAltaService(transactionOver(tx)).crear(actor, {
    claveEnvio: randomUUID(),
    datosGenerales: {
      numOficio: 'OF-24',
      dependencia: { texto: 'Una dependencia' },
      responsable: 'Ana',
      proyecto: { texto: 'Un proyecto nuevo' },
    },
    tarjetas: [
      { tipo: 'aplicacion', nombre: 'Portal', criticidadId: criticidad.id },
      { tipo: 'base_datos', nombre: 'BD', motor: 'PostgreSQL' },
    ],
  });
  const service = new SolicitudEdicionService(new SolicitudService(transactionOver(tx)));
  const como = () => actAs(tx, 'rol_programador', usuarioId);
  const leer = async () => {
    await como();
    return service.leer(tx, id);
  };
  const guardar = async (cambios: CambiosSolicitud) => {
    await como();
    return service.guardar(tx, usuarioId, id, parseCambiosSolicitud(cambios));
  };
  const eventos = async () => {
    await actAs(tx, 'rol_administrador', 1);
    const filas = await tx.historial_solicitud.findMany({
      where: { solicitud_id: id },
      orderBy: { id: 'asc' },
      select: { evento: true },
    });
    return filas.map((f) => f.evento);
  };
  return { id, usuarioId, criticidadId: criticidad.id, como, leer, guardar, eventos };
}

const en = <T>(fn: (p: Awaited<ReturnType<typeof preparar>>, tx: Tx) => Promise<T>) =>
  inRollback(ADMIN, async (tx) => fn(await preparar(tx), tx));

describe('editing my solicitud', () => {
  it('without changes writes nothing', async () => {
    await en(async (p) => {
      const leida = await p.leer();
      expect(await p.guardar(sinCambios(leida))).toEqual({ id: p.id, version: leida.version });
      expect(await p.eventos()).toEqual(['creada']);
    });
  });

  it('saves the general data, changes, adds and withdraws tarjetas, with the event `editada`', async () => {
    await en(async (p) => {
      const leida = await p.leer();
      const cambios = sinCambios(leida);
      cambios.datosGenerales.responsable = 'Otra persona';
      cambios.tarjetas = [
        { ...cambios.tarjetas[0]!, nombre: 'Portal nuevo' },
        { tipo: 'api', nombre: 'API' },
      ];
      const guardada = await p.guardar(cambios);
      expect(guardada.version).toBe(leida.version + 1);

      const despues = await p.leer();
      expect(despues.responsable).toBe('Otra persona');
      expect(despues.tarjetas.map((t) => t.nombre)).toEqual(['Portal nuevo', 'API']);
      expect(await p.eventos()).toEqual(['creada', 'editada']);
    });
  });

  it('refuses an old version, and a tarjeta of another solicitud', async () => {
    await en(async (p) => {
      const leida = await p.leer();
      const cambios = sinCambios(leida);
      cambios.datosGenerales.responsable = 'Primero';
      await p.guardar(cambios);
      await expect(p.guardar(cambios)).rejects.toThrow('La solicitud cambió, recarga.');
      const ajena = sinCambios(await p.leer());
      ajena.tarjetas[0] = { ...ajena.tarjetas[0]!, id: 2_000_000_000 };
      await expect(p.guardar(ajena)).rejects.toThrow('La solicitud cambió, recarga.');
    });
  });

  it('keeps a deactivated value that it already had, and does not accept it as new', async () => {
    await en(async (p, tx) => {
      await actAs(tx, 'rol_administrador', 1);
      await tx.criticidad.update({ where: { id: p.criticidadId }, data: { activo: false } });
      const leida = await p.leer();
      expect(leida.catalogos.criticidad.map((c) => c.id)).toContain(p.criticidadId);
      const cambios = sinCambios(leida);
      cambios.tarjetas[0]!.nombre = 'Otro nombre';
      await p.guardar(cambios);

      const nueva = sinCambios(await p.leer());
      nueva.tarjetas.push({ tipo: 'aplicacion', nombre: 'x', criticidadId: p.criticidadId });
      await expect(p.guardar(nueva)).rejects.toThrow();
    });
  });

  it('locks a created tarjeta and the proyecto', async () => {
    await en(async (p, tx) => {
      await actAs(tx, 'rol_administrador', 1);
      const proyecto = await tx.proyecto.create({
        data: {
          nombre: 'Proyecto HU-24',
          dependencia: { create: { nombre: 'Dependencia HU-24' } },
        },
        select: { id: true },
      });
      const servicio = await tx.servicio.create({
        data: {
          tipo: 'aplicacion',
          nombre: 'Portal creado',
          proyecto_id: proyecto.id,
          aplicacion: { create: {} },
        },
        select: { id: true },
      });
      await p.como();
      const antes = await p.leer();
      await actAs(tx, 'rol_administrador', 1);
      await tx.elemento_solicitado.update({
        where: { id: antes.tarjetas[0]!.id },
        data: { servicio_id: servicio.id },
        select: { id: true },
      });

      const leida = await p.leer();
      expect(leida.proyectoBloqueado).toBe(true);
      expect(leida.tarjetas[0]!.creada).toBe(true);

      const sinElla = sinCambios(leida);
      sinElla.tarjetas.shift();
      await expect(p.guardar(sinElla)).rejects.toThrow();
      const otroProyecto = sinCambios(leida);
      otroProyecto.datosGenerales.proyecto = { texto: 'Otro' };
      await expect(p.guardar(otroProyecto)).rejects.toThrow();

      // Neither does the department change what was created (HU-53)
      await actAs(tx, 'rol_administrador', 1);
      const delDepartamento = new SolicitudEdicionService(
        new SolicitudService(transactionOver(tx)),
      );
      expect((await delDepartamento.leer(tx, p.id)).proyectoBloqueado).toBe(true);
      await expect(
        delDepartamento.guardar(tx, 1, p.id, parseCambiosSolicitud(otroProyecto)),
      ).rejects.toThrow();

      // The database says the same without the API (D-97): the last one, because the rejection ends the transaction
      await p.como();
      await expect(
        tx.solicitud.update({
          where: { id: p.id },
          data: { proyecto_nuevo_nombre: 'Otro' },
          select: { id: true },
        }),
      ).rejects.toThrow('El proyecto ya se creó');
    });
  });

  it('the database does not let all the tarjetas be withdrawn', async () => {
    await en(async (p, tx) => {
      await p.como();
      await tx.elemento_solicitado.updateMany({
        where: { solicitud_id: p.id },
        data: { retirado_en: new Date() },
      });
      // Deferred: it is checked when the transaction would commit
      await expect(tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE')).rejects.toThrow(
        'al menos un servicio',
      );
    });
  });
});

describe('modifying a solicitud (HU-53)', () => {
  it('the DBA who attends it corrects it and adds a tarjeta, with the event `editada`', async () => {
    await en(async (p, tx) => {
      await actAs(tx, 'rol_administrador', 1);
      const dba = await createUsuario(tx, 'dba_hu53', 'trabajador');
      await tx.solicitud.update({
        where: { id: p.id },
        data: { asignado_a_id: dba, estado: 'asignado' },
        select: { id: true },
      });
      const service = new SolicitudEdicionService(new SolicitudService(transactionOver(tx)));
      await actAs(tx, 'rol_dba', dba);
      const leida = await service.leer(tx, p.id);
      expect(leida.proyectoBloqueado).toBe(false);
      const cambios = sinCambios(leida);
      cambios.datosGenerales.numOficio = 'OF-53';
      cambios.tarjetas.push({ tipo: 'api', nombre: 'Agregada' });
      await service.guardar(tx, dba, p.id, parseCambiosSolicitud(cambios));

      const despues = await service.leer(tx, p.id);
      expect(despues.numOficio).toBe('OF-53');
      expect(despues.tarjetas.map((t) => t.nombre)).toContain('Agregada');
      expect(await p.eventos()).toEqual(['creada', 'editada']);
    });
  });
});

describe('cancelling my solicitud (HU-25)', () => {
  const cancelar = async (p: Awaited<ReturnType<typeof preparar>>, tx: Tx, body: unknown) => {
    const service = new SolicitudCancelacionService(new SolicitudService(transactionOver(tx)));
    await p.como();
    return service.cancelar(
      tx,
      { usuarioId: p.usuarioId, rol: 'programador' },
      p.id,
      parseCancelacion(body),
    );
  };
  const guardada = async (p: Awaited<ReturnType<typeof preparar>>, tx: Tx) => {
    await actAs(tx, 'rol_administrador', 1);
    return tx.solicitud.findUniqueOrThrow({
      where: { id: p.id },
      select: {
        estado: true,
        cerrada_en: true,
        historial_solicitud: {
          orderBy: { id: 'asc' },
          select: { evento: true, estado_anterior: true, motivo: true },
        },
      },
    });
  };

  it('in Solicitado needs no reason, and records the event', async () => {
    await en(async (p, tx) => {
      const { version } = await p.leer();
      expect(await cancelar(p, tx, { version })).toEqual({ id: p.id, version: version + 1 });
      const despues = await guardada(p, tx);
      expect(despues.estado).toBe('cancelado');
      expect(despues.cerrada_en).not.toBeNull();
      expect(despues.historial_solicitud.at(-1)).toEqual({
        evento: 'cancelada',
        estado_anterior: 'solicitado',
        motivo: null,
      });
    });
  });

  it('from Asignado on needs one, and an old version is refused', async () => {
    await en(async (p, tx) => {
      const antes = (await p.leer()).version;
      await actAs(tx, 'rol_administrador', 1);
      const dba = await createUsuario(tx, 'dba_hu25', 'trabajador');
      const { version } = await tx.solicitud.update({
        where: { id: p.id },
        data: { asignado_a_id: dba, estado: 'asignado' },
        select: { version: true },
      });
      // The person still sees it as Solicitado
      await expect(cancelar(p, tx, { version: antes })).rejects.toThrow('La solicitud cambió');
      await expect(cancelar(p, tx, { version, motivo: '   ' })).rejects.toThrow();
      await cancelar(p, tx, { version, motivo: ' Ya no se necesita ' });
      expect((await guardada(p, tx)).historial_solicitud.at(-1)).toEqual({
        evento: 'cancelada',
        estado_anterior: 'asignado',
        motivo: 'Ya no se necesita',
      });
    });
  });
});
