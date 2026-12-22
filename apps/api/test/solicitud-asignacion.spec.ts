// Assigning and reassigning (HU-27) with the real database and roles. Ends in ROLLBACK.
import { afterAll, describe, expect, it } from 'vitest';
import { parseAsignacion } from '../src/solicitudes/asignacion/solicitud-asignacion.dto.js';
import { SolicitudAsignacionService } from '../src/solicitudes/asignacion/solicitud-asignacion.service.js';
import { SolicitudService } from '../src/solicitudes/solicitud.service.js';
import { createSolicitudFixture } from './utils/solicitud-fixture.ts';
import { actAs, closeDatabase, inRollback, transactionOver } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;

describe('assigning a solicitud', () => {
  it('assigns, demands a reason to reassign, goes back to Asignado and writes the history', async () => {
    await inRollback(ADMIN, async (tx) => {
      const f = await createSolicitudFixture(tx, '_hu27');
      await actAs(tx, 'rol_administrador', 1);
      const service = new SolicitudAsignacionService(new SolicitudService(transactionOver(tx)));
      const carga = async (id: number) =>
        (await service.encargados(tx)).find((e) => e.id === id)?.carga;
      const { id } = f.s1;
      expect(await carga(f.d1)).toBe(0);
      expect((await service.encargados(tx)).map((e) => e.id)).not.toContain(f.p1);

      const asignar = (version: number, encargadoId: number, motivo?: string) =>
        service.asignar(tx, 1, id, { version, encargadoId, ...(motivo && { motivo }) });
      await expect(asignar(1, f.p1)).rejects.toMatchObject({ status: 400 });
      await expect(asignar(9, f.d1)).rejects.toMatchObject({ kind: 'version_desactualizada' });
      const { version } = await asignar(1, f.d1);
      expect(await carga(f.d1)).toBe(1);

      await expect(asignar(version, f.d2)).rejects.toMatchObject({ status: 400 });
      await expect(asignar(version, f.d1, 'x')).rejects.toMatchObject({ status: 400 });
      await actAs(tx, 'rol_dba', f.d1);
      await tx.solicitud.update({
        where: { id },
        data: { estado: 'en_curso' },
        select: { id: true },
      });
      await actAs(tx, 'rol_administrador', 1);
      await asignar(version + 1, f.d2, 'Vacaciones');

      const fila = await tx.solicitud.findUniqueOrThrow({
        where: { id },
        select: { estado: true, asignado_a_id: true },
      });
      expect(fila).toEqual({ estado: 'asignado', asignado_a_id: f.d2 });
      const historial = await tx.historial_solicitud.findMany({
        where: { solicitud_id: id, evento: { in: ['asignada', 'reasignada'] } },
        orderBy: { id: 'asc' },
        select: { evento: true, asignado_anterior_id: true, asignado_nuevo_id: true, motivo: true },
      });
      expect(historial).toEqual([
        { evento: 'asignada', asignado_anterior_id: null, asignado_nuevo_id: f.d1, motivo: null },
        {
          evento: 'reasignada',
          asignado_anterior_id: f.d1,
          asignado_nuevo_id: f.d2,
          motivo: 'Vacaciones',
        },
      ]);
    });
  });

  it('refuses a body that is not valid', () => {
    for (const body of [{}, { version: 1 }, { version: '1', encargadoId: 2 }]) {
      expect(() => parseAsignacion(body)).toThrow();
    }
  });
});
