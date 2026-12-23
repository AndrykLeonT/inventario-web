// The card «Solicitudes» of the panel (HU-41) with the real database and roles. The test database may have data of its
// own, so the counts are compared with what there was before. Ends in ROLLBACK.
import { afterAll, describe, expect, it } from 'vitest';
import type { IndicadoresSolicitudes } from '@inventario/shared';
import type { SessionUser } from '../src/auth/session.service.js';
import { SolicitudIndicadoresService } from '../src/solicitudes/indicadores/solicitud-indicadores.service.js';
import { createSolicitudFixture } from './utils/solicitud-fixture.ts';
import { actAs, closeDatabase, inRollback, transactionOver } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;
const ACTOR = { usuarioId: 1, rol: 'administrador' } as SessionUser;

const de = (datos: IndicadoresSolicitudes, estado: string) =>
  datos.porEstado.find((e) => e.estado === estado)!.total;

describe('SolicitudIndicadoresService', () => {
  it('counts the open solicitudes by state and the load of each encargado', () =>
    inRollback(ADMIN, async (tx) => {
      const service = new SolicitudIndicadoresService(transactionOver(tx));
      const antes = await service.obtener(ACTOR, {});
      const f = await createSolicitudFixture(tx, '_hu41');
      await actAs(tx, 'rol_administrador', 1);
      await tx.solicitud.update({
        where: { id: f.s1.id },
        data: { asignado_a_id: f.d1, estado: 'asignado' },
        select: { id: true },
      });

      const despues = await service.obtener(ACTOR, {});
      expect(despues.porEstado.map((e) => e.estado)).toEqual([
        'solicitado',
        'asignado',
        'en_curso',
        'pendiente',
      ]);
      expect(de(despues, 'solicitado') - de(antes, 'solicitado')).toBe(1);
      expect(de(despues, 'asignado') - de(antes, 'asignado')).toBe(1);

      const encargado = (id: number) => despues.porEncargado.find((e) => e.id === id);
      expect(encargado(f.d1)).toMatchObject({ total: 1, activo: true });
      expect(encargado(f.d2)).toMatchObject({ total: 0, activo: true });
      expect(encargado(f.p1)).toBeUndefined();
      const totales = despues.porEncargado.map((e) => e.total);
      expect(totales).toEqual([...totales].sort((a, b) => b - a));
    }));

  it('does not list a deactivated user without solicitudes', () =>
    inRollback(ADMIN, async (tx) => {
      const service = new SolicitudIndicadoresService(transactionOver(tx));
      const f = await createSolicitudFixture(tx, '_hu41b');
      await actAs(tx, 'rol_administrador', 1);
      await tx.usuario.update({
        where: { id: f.d2 },
        data: { activo: false },
        select: { id: true },
      });
      const { porEncargado } = await service.obtener(ACTOR, {});
      expect(porEncargado.map((e) => e.id)).not.toContain(f.d2);
    }));
});
