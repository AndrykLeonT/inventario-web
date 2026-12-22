// The detail of my solicitud (HU-23, HU-40) with the real database and roles: only the own one, never the Notas, the
// chain down to the IP and the history of states. Ends in ROLLBACK.
import { afterAll, describe, expect, it } from 'vitest';
import type { SessionUser } from '../src/auth/session.service.js';
import { SolicitudDetalleService } from '../src/solicitudes/detalle/solicitud-detalle.service.js';
import { SolicitudAccessService } from '../src/solicitudes/solicitud-access.service.js';
import { createSolicitudFixture } from './utils/solicitud-fixture.ts';
import { actAs, closeDatabase, inRollback } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;

describe('the detail of my solicitud', () => {
  it('gives the chain down to the IP and the history, without the Notas', async () => {
    await inRollback(ADMIN, async (tx) => {
      const f = await createSolicitudFixture(tx, '_hu23');
      await actAs(tx, 'rol_administrador', 1);
      const proyecto = await tx.proyecto.create({
        data: {
          nombre: 'Proyecto HU-23',
          dependencia: { create: { nombre: 'Dependencia HU-23' } },
        },
        select: { id: true },
      });
      const host = await tx.host_fisico.create({
        data: { nombre: 'host.hu23.test' },
        select: { id: true },
      });
      const forti = await tx.forti.create({ data: { nombre: 'Forti HU-23' } });
      const red = await tx.red.create({
        data: { nombre: 'Red HU-23', forti_id: forti.id },
        select: { id: true },
      });
      const vlan = await tx.vlan.create({
        data: { nombre: 'VLAN HU-23', forti_id: forti.id, red_id: red.id },
        select: { id: true },
      });
      const tipo = await tx.tipo_asignacion_ip.create({
        data: { nombre: 'Servidor virtual HU-23' },
      });
      const ip = await tx.ip.create({
        data: { direccion: '10.23.0.1', vlan_id: vlan.id, tipo_asignacion_id: tipo.id },
        select: { id: true },
      });
      const vm = await tx.servidor_virtual.create({
        data: { nombre: 'vm-hu23', host_fisico_id: host.id, ip_id: ip.id },
        select: { id: true },
      });
      const servicio = await tx.servicio.create({
        data: {
          tipo: 'base_datos',
          nombre: 'BD HU-23',
          proyecto_id: proyecto.id,
          servidor_virtual_id: vm.id,
          base_datos: { create: {} },
        },
        select: { id: true },
      });
      await tx.elemento_solicitado.create({
        data: {
          solicitud_id: f.s1.id,
          tipo: 'base_datos',
          nombre: 'BD',
          servicio_id: servicio.id,
        },
        select: { id: true },
      });
      await tx.solicitud.update({
        where: { id: f.s1.id },
        data: { asignado_a_id: f.d1, estado: 'asignado', notas: 'Solo del departamento' },
        select: { id: true },
      });
      for (const [evento, estado_anterior, estado_nuevo, motivo] of [
        ['asignada', 'solicitado', 'asignado', null],
        ['reasignada', 'asignado', 'asignado', 'interno'],
        ['cambio_estado', 'asignado', 'pendiente', 'Falta disco.'],
      ] as const) {
        await tx.historial_solicitud.create({
          data: {
            solicitud_id: f.s1.id,
            evento,
            estado_anterior,
            estado_nuevo,
            motivo,
            usuario_id: 1,
          },
          select: { id: true },
        });
      }

      const service = new SolicitudDetalleService();
      const access = new SolicitudAccessService();
      const pedir = async (usuarioId: number, id: number) => {
        const actor = { usuarioId, rol: 'programador' } as SessionUser;
        await actAs(tx, 'rol_programador', usuarioId);
        await access.authorize(tx, actor, 'ver', id);
        return service.get(tx, id);
      };
      const detalle = await pedir(f.p1, f.s1.id);

      expect(detalle.encargado).toBe('Usuario dba_uno_hu23');
      expect(detalle.tarjetas.map((t) => [t.creado, t.servicio])).toEqual([
        [false, null],
        [true, { servidorVirtual: 'vm-hu23', ip: '10.23.0.1' }],
      ]);
      expect(detalle.historial.map((e) => [e.estado, e.motivo])).toEqual([
        ['asignado', null],
        ['pendiente', 'Falta disco.'],
      ]);
      expect(JSON.stringify(detalle)).not.toContain('Solo del departamento');

      await expect(pedir(f.p2, f.s1.id)).rejects.toThrow('no existe');
      await expect(pedir(f.p1, 0)).rejects.toThrow('no existe');
    });
  });
});
