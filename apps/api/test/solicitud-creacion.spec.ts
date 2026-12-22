// Creating what a solicitud asks (HU-44.2, HU-30.1) with the real database and roles. Ends in ROLLBACK.
import { afterAll, describe, expect, it } from 'vitest';
import type { SessionUser } from '../src/auth/session.service.js';
import { parseAltaDto } from '../src/inventario/alta/alta.dto.js';
import { AltaService } from '../src/inventario/alta/alta.service.js';
import { PorVencerService } from '../src/inventario/por-vencer/por-vencer.service.js';
import { parseOrigen } from '../src/solicitudes/creacion/origen.dto.js';
import { SolicitudParaCrearService } from '../src/solicitudes/creacion/solicitud-para-crear.service.js';
import { createSolicitudFixture } from './utils/solicitud-fixture.ts';
import { actAs, closeDatabase, inRollback, transactionOver } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;

describe('creating what a solicitud asks', () => {
  it('creates the proyecto and then the servicio, linked, and only once', async () => {
    await inRollback(ADMIN, async (tx) => {
      const f = await createSolicitudFixture(tx, '_hu30');
      const { id } = f.s1;
      await actAs(tx, 'rol_administrador', 1);
      await tx.solicitud.update({
        where: { id },
        data: {
          proyecto_id: null,
          proyecto_nuevo_nombre: 'Proyecto HU-30',
          asignado_a_id: f.d1,
          estado: 'asignado',
        },
        select: { id: true },
      });
      const tarjeta = await tx.elemento_solicitado.create({
        data: {
          solicitud_id: id,
          tipo: 'base_datos',
          nombre: 'bd_hu30',
          datos_solicitados: { motor: 'PostgreSQL', puerto: '5432' },
          fecha_vencimiento: new Date('2099-01-01'),
        },
        select: { id: true },
      });
      await actAs(tx, 'rol_dba', f.d1);
      await tx.solicitud.update({
        where: { id },
        data: { estado: 'en_curso' },
        select: { id: true },
      });

      const actor = { usuarioId: f.d1, rol: 'trabajador' } as SessionUser;
      const alta = new AltaService(transactionOver(tx));
      const lista = new SolicitudParaCrearService(transactionOver(tx));
      const mias = { asignado_a_id: f.d1 };
      expect((await lista.list(actor, mias, 'base_datos'))[0]).toMatchObject({
        opciones: [],
        aviso: 'Primero crea el proyecto de la solicitud.',
      });
      const [para] = await lista.list(actor, mias, 'proyecto');
      expect(para!.opciones[0]!.prellenado['nombre']).toBe('Proyecto HU-30');

      const proyecto = await alta.crear(
        actor,
        parseAltaDto('proyecto', {
          nombre: 'Proyecto HU-30',
          dependencia: { nombre: 'Dependencia HU-30' },
          activo: true,
        }),
        parseOrigen('proyecto', { origen: { solicitudId: id } }),
      );
      const [conTarjeta] = await lista.list(actor, mias, 'base_datos');
      expect(conTarjeta!.opciones[0]).toMatchObject({
        tarjetaId: tarjeta.id,
        fechaVencimiento: '2099-01-01',
        prellenado: {
          motor: 'PostgreSQL',
          puerto: '5432',
          nombre: 'bd_hu30',
          fechaVencimiento: '2099-01-01',
        },
      });

      const crear = (nombre: string) =>
        alta.crear(
          actor,
          parseAltaDto('base_datos', {
            nombre,
            proyectoId: proyecto.id,
            activo: true,
            respaldos: [],
            fechaVencimiento: '2099-01-01',
          }),
          parseOrigen('base_datos', { origen: { solicitudId: id, tarjetaId: tarjeta.id } }),
        );
      const servicio = await crear('bd_hu30');
      await expect(crear('otra_hu30')).rejects.toMatchObject({ kind: 'version_desactualizada' });

      const creado = await tx.servicio.findUniqueOrThrow({
        where: { id: servicio.id },
        select: { motivo_creacion: true, fecha_vencimiento: true },
      });
      expect(creado.motivo_creacion).toContain('para cumplir con la solicitud');
      expect(creado.fecha_vencimiento).toEqual(new Date('2099-01-01'));
      const solicitud = await tx.solicitud.findUniqueOrThrow({
        where: { id },
        select: {
          proyecto_id: true,
          elemento_solicitado: { where: { id: tarjeta.id }, select: { servicio_id: true } },
          historial_solicitud: { where: { evento: 'elemento_creado' }, select: { id: true } },
        },
      });
      expect(solicitud.proyecto_id).toBe(proyecto.id);
      expect(solicitud.elemento_solicitado[0]!.servicio_id).toBe(servicio.id);
      expect(solicitud.historial_solicitud).toHaveLength(2);

      // «Servicios por vencer» says its proyecto and who asked for it (HU-43)
      const porVencer = await new PorVencerService(transactionOver(tx)).list(
        actor,
        new Date('2098-12-31T19:00:00Z'),
      );
      expect(
        porVencer.find((r) => r.id === servicio.id && r.entidad === 'base_datos'),
      ).toMatchObject({
        proyecto: 'Proyecto HU-30',
        solicito: expect.any(String),
        solicitudCancelada: false,
      });
    });
  });

  it('refuses a DBA who does not attend it', async () => {
    await inRollback(ADMIN, async (tx) => {
      const f = await createSolicitudFixture(tx, '_hu44');
      await actAs(tx, 'rol_dba', f.d2);
      const alta = new AltaService(transactionOver(tx));
      await expect(
        alta.crear(
          { usuarioId: f.d2, rol: 'trabajador' } as SessionUser,
          parseAltaDto('proyecto', { nombre: 'P', dependencia: { nombre: 'D' }, activo: true }),
          parseOrigen('proyecto', { origen: { solicitudId: f.s1.id } }),
        ),
      ).rejects.toMatchObject({ status: 403 });
    });
  });

  it('keeps the reason that was written without a solicitud, and refuses a broken origin', () => {
    expect(parseOrigen('api', { motivoCreacion: ' Migración ' })).toEqual({
      motivoCreacion: 'Migración',
    });
    expect(parseOrigen('red', { origen: { solicitudId: 1 } })).toEqual({});
    expect(() => parseOrigen('api', { origen: { solicitudId: 1 } })).toThrow();
  });
});
