// My assignments (HU-28) and the detail of who attends (HU-54) with the real database and roles. Ends in ROLLBACK.
import { afterAll, describe, expect, it } from 'vitest';
import type { SessionUser } from '../src/auth/session.service.js';
import { SolicitudAsignacionService } from '../src/solicitudes/asignacion/solicitud-asignacion.service.js';
import { SolicitudAsignadasService } from '../src/solicitudes/atencion/solicitud-asignadas.service.js';
import { SolicitudAtencionService } from '../src/solicitudes/atencion/solicitud-atencion.service.js';
import { SolicitudService } from '../src/solicitudes/solicitud.service.js';
import { createSolicitudFixture } from './utils/solicitud-fixture.ts';
import { actAs, closeDatabase, inRollback, transactionOver } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;

describe('who attends', () => {
  it('lists only mine and opens the detail with its history, as DBA', async () => {
    await inRollback(ADMIN, async (tx) => {
      const f = await createSolicitudFixture(tx, '_hu54');
      await actAs(tx, 'rol_administrador', 1);
      const asignacion = new SolicitudAsignacionService(new SolicitudService(transactionOver(tx)));
      await asignacion.asignar(tx, 1, f.s1.id, { version: 1, encargadoId: f.d1 });
      await asignacion.asignar(tx, 1, f.s2.id, { version: 1, encargadoId: f.d2 });
      await tx.elemento_solicitado.create({
        data: {
          solicitud_id: f.s1.id,
          tipo: 'base_datos',
          nombre: 'bd_hu54',
          datos_solicitados: { motor: 'PostgreSQL', puerto: '5432' },
        },
        select: { id: true },
      });

      await actAs(tx, 'rol_dba', f.d1);
      await tx.solicitud.update({
        where: { id: f.s1.id },
        data: { estado: 'en_curso' },
        select: { id: true },
      });
      const actor = { usuarioId: f.d1, rol: 'trabajador' } as SessionUser;
      const lista = await new SolicitudAsignadasService(transactionOver(tx)).list(actor, {});
      expect(lista.map((s) => s.folio)).toEqual([f.s1.folio]);
      expect(lista[0]!.fechaAsignacion).not.toBeNull();

      const detalle = await new SolicitudAtencionService().get(tx, f.s1.id);
      expect(detalle).toMatchObject({
        folio: f.s1.folio,
        estado: 'en_curso',
        encargadoId: f.d1,
        editadaDespuesDeAsignar: false,
      });
      expect(detalle.elementos.at(-1)).toMatchObject({
        nombre: 'bd_hu54',
        datos: [
          { etiqueta: 'Motor', valor: 'PostgreSQL' },
          { etiqueta: 'Puerto', valor: '5432' },
        ],
      });
      expect(detalle.historial.at(-1)).toMatchObject({ evento: 'asignada' });
      expect(detalle.historial.at(-1)!.detalle).toContain('Encargado:');
    });
  });
});
