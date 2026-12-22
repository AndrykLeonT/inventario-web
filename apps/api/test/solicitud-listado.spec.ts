// "Mis solicitudes" (HU-22) with the real database and roles: only the own ones come. Ends in ROLLBACK.
import { afterAll, describe, expect, it } from 'vitest';
import type { SessionUser } from '../src/auth/session.service.js';
import { SolicitudListadoService } from '../src/solicitudes/listado/solicitud-listado.service.js';
import { SolicitudAccessService } from '../src/solicitudes/solicitud-access.service.js';
import { createSolicitudFixture } from './utils/solicitud-fixture.ts';
import { actAs, closeDatabase, inRollback, transactionOver } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;

describe('the list of my solicitudes', () => {
  it('brings only the own ones, with the proyecto and who attends it', async () => {
    await inRollback(ADMIN, async (tx) => {
      const f = await createSolicitudFixture(tx, '_hu22');
      await actAs(tx, 'rol_administrador', 1);
      await tx.solicitud.update({
        where: { id: f.s1.id },
        data: { asignado_a_id: f.d1, estado: 'asignado' },
        select: { id: true },
      });
      const service = new SolicitudListadoService(transactionOver(tx));
      const access = new SolicitudAccessService();
      const mias = (usuarioId: number) => {
        const actor = { usuarioId, rol: 'programador' } as SessionUser;
        return service.list(actor, access.scope(actor).where);
      };

      expect(await mias(f.p1)).toMatchObject([
        {
          folio: f.s1.folio,
          proyecto: 'Proyecto OF-1_hu22',
          numOficio: 'OF-1_hu22',
          estado: 'asignado',
          encargado: 'Usuario dba_uno_hu22',
          cerradaEl: null,
        },
      ]);
      expect((await mias(f.p2)).map((s) => s.folio)).toEqual([f.s2.folio]);

      // Even without the filter of the policy, the database only gives its own (RLS)
      const sinFiltro = await service.list(
        { usuarioId: f.p2, rol: 'programador' } as SessionUser,
        {},
      );
      expect(sinFiltro.map((s) => s.id)).toEqual([f.s2.id]);
    });
  });
});
