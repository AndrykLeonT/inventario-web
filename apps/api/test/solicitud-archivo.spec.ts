// The archive (HU-33) and reading someone else's solicitud (HU-52) with the real database and roles. Ends in ROLLBACK.
import { afterAll, describe, expect, it } from 'vitest';
import type { SessionUser } from '../src/auth/session.service.js';
import { SolicitudAtencionService } from '../src/solicitudes/atencion/solicitud-atencion.service.js';
import { SolicitudBandejaService } from '../src/solicitudes/bandeja/solicitud-bandeja.service.js';
import { SolicitudAccessService } from '../src/solicitudes/solicitud-access.service.js';
import { createSolicitudFixture } from './utils/solicitud-fixture.ts';
import { actAs, closeDatabase, inRollback, transactionOver } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;

describe('the archive and the read-only detail', () => {
  it('lists the closed ones of who attends them and hides the Notas from who does not', async () => {
    await inRollback(ADMIN, async (tx) => {
      const f = await createSolicitudFixture(tx, '_hu33');
      const { id } = f.s1;
      await actAs(tx, 'rol_administrador', 1);
      await tx.solicitud.update({
        where: { id },
        data: { estado: 'asignado', asignado_a_id: f.d1, notas: 'Secreto' },
        select: { id: true },
      });
      await tx.solicitud.update({
        where: { id },
        data: { estado: 'cancelado' },
        select: { id: true },
      });

      const bandeja = new SolicitudBandejaService(transactionOver(tx));
      const access = new SolicitudAccessService();
      const archivo = async (usuarioId: number) => {
        const actor = { usuarioId, rol: 'trabajador' } as SessionUser;
        await actAs(tx, 'rol_dba', usuarioId);
        const todas = { tamano: 'todos' as const };
        return (await bandeja.list(actor, access.scope(actor).where, todas, true)).filas;
      };
      expect(await archivo(f.d1)).toMatchObject([{ id, estado: 'cancelado' }]);
      expect(await archivo(f.d2)).toEqual([]);

      const ajena = await new SolicitudAtencionService().get(tx, id, true);
      expect(ajena).toMatchObject({ soloLectura: true, notas: null, historial: [] });
    });
  });
});
