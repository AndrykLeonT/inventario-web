// Finishing (HU-30.2) and reopening (HU-42) with the real database and roles. Ends in ROLLBACK.
import { afterAll, describe, expect, it } from 'vitest';
import type { SessionUser } from '../src/auth/session.service.js';
import { SolicitudAsignacionService } from '../src/solicitudes/asignacion/solicitud-asignacion.service.js';
import { SolicitudAtencionService } from '../src/solicitudes/atencion/solicitud-atencion.service.js';
import { SolicitudDetalleService } from '../src/solicitudes/detalle/solicitud-detalle.service.js';
import { parseCambioDeEstado } from '../src/solicitudes/estado/solicitud-estado.dto.js';
import { SolicitudEstadoService } from '../src/solicitudes/estado/solicitud-estado.service.js';
import { SolicitudAccessService } from '../src/solicitudes/solicitud-access.service.js';
import { SolicitudService } from '../src/solicitudes/solicitud.service.js';
import { crearServicioEn } from '../src/inventario/servicio.js';
import { createSolicitudFixture } from './utils/solicitud-fixture.ts';
import { actAs, closeDatabase, inRollback, transactionOver } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;

describe('finishing and reopening', () => {
  it('asks for everything to exist, reopens with a reason and hands it over if who attended is inactive', async () => {
    await inRollback(ADMIN, async (tx) => {
      const f = await createSolicitudFixture(tx, '_hu42');
      const solicitudes = new SolicitudService(transactionOver(tx));
      const service = new SolicitudEstadoService(solicitudes);
      const { id } = f.s1;
      await actAs(tx, 'rol_administrador', 1);
      await new SolicitudAsignacionService(solicitudes).asignar(tx, 1, id, {
        version: 1,
        encargadoId: f.d1,
      });
      const dba = { usuarioId: f.d1, rol: 'trabajador' };
      const admin = { usuarioId: 1, rol: 'administrador' };
      await actAs(tx, 'rol_dba', f.d1);
      let { version } = await service.cambiar(tx, dba, id, { version: 2, accion: 'iniciar' });

      const atencion = new SolicitudAtencionService();
      const faltantes = (await atencion.get(tx, id)).faltantes;
      expect(faltantes.length).toBeGreaterThan(0);
      await expect(
        service.cambiar(tx, dba, id, { version, accion: 'finalizar' }),
      ).rejects.toMatchObject({
        status: 400,
      });

      // Everything that is asked is created and linked
      const solicitud = await tx.solicitud.findUniqueOrThrow({
        where: { id },
        select: {
          proyecto_id: true,
          elemento_solicitado: {
            where: { retirado_en: null, servicio_id: null },
            select: { id: true, tipo: true, nombre: true },
          },
        },
      });
      let proyectoId = solicitud.proyecto_id;
      if (proyectoId === null) {
        const dependencia = await tx.dependencia.create({
          data: { nombre: 'Dep HU-42' },
          select: { id: true },
        });
        const proyecto = await tx.proyecto.create({
          data: { nombre: 'Proyecto HU-42', dependencia_id: dependencia.id },
          select: { id: true },
        });
        proyectoId = proyecto.id;
        ({ version } = await solicitudes.updateInTransaction(tx, id, version, {
          proyecto_id: proyectoId,
        }));
      }
      for (const tarjeta of solicitud.elemento_solicitado) {
        const creado = await crearServicioEn(tx, {
          tipo: tarjeta.tipo,
          servicio: { nombre: tarjeta.nombre, proyecto_id: proyectoId },
          extension: {},
        });
        await tx.elemento_solicitado.update({
          where: { id: tarjeta.id },
          data: { servicio_id: creado.id },
          select: { id: true },
        });
      }
      ({ version } = await service.cambiar(tx, dba, id, { version, accion: 'finalizar' }));
      ({ version } = await service.cambiar(tx, dba, id, {
        version,
        accion: 'reabrir',
        motivo: 'Faltó algo',
      }));
      const reabierta = await atencion.get(tx, id);
      expect(reabierta).toMatchObject({ estado: 'pendiente', cerradaEl: null, encargadoId: f.d1 });
      expect(reabierta.aviso!.motivo).toBe('Faltó algo');
      ({ version } = await service.cambiar(tx, dba, id, { version, accion: 'retomar' }));
      ({ version } = await service.cambiar(tx, dba, id, { version, accion: 'finalizar' }));

      await actAs(tx, 'rol_administrador', 1);
      await tx.usuario.update({
        where: { id: f.d1 },
        data: { activo: false },
        select: { id: true },
      });
      const reabrir = { version, accion: 'reabrir' as const, motivo: 'Otra vez' };
      await expect(service.cambiar(tx, admin, id, reabrir)).rejects.toMatchObject({ status: 400 });
      await service.cambiar(tx, admin, id, { ...reabrir, encargadoId: f.d2 });
      expect(await atencion.get(tx, id)).toMatchObject({ estado: 'pendiente', encargadoId: f.d2 });

      await actAs(tx, 'rol_programador', f.p1);
      const visto = await new SolicitudDetalleService().get(tx, id);
      expect(visto.historial.at(-1)).toMatchObject({ estado: 'pendiente', motivo: 'Otra vez' });
    });
  });

  it('is not for another DBA nor for the programador, and reopening needs a reason', async () => {
    await inRollback(ADMIN, async (tx) => {
      const f = await createSolicitudFixture(tx, '_hu42b');
      const access = new SolicitudAccessService();
      await actAs(tx, 'rol_dba', f.d2);
      await expect(
        access.authorize(
          tx,
          { usuarioId: f.d2, rol: 'trabajador' } as SessionUser,
          'reabrir',
          f.s1.id,
        ),
      ).rejects.toMatchObject({ status: 403 });
      await actAs(tx, 'rol_programador', f.p1);
      await expect(
        access.authorize(
          tx,
          { usuarioId: f.p1, rol: 'programador' } as SessionUser,
          'reabrir',
          f.s1.id,
        ),
      ).rejects.toMatchObject({ status: 403 });
      expect(() => parseCambioDeEstado({ version: 1, accion: 'reabrir' })).toThrow();
      expect(() =>
        parseCambioDeEstado({ version: 1, accion: 'finalizar', encargadoId: 2 }),
      ).toThrow();
    });
  });
});
