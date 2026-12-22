// Changing the state (HU-29) and the Notas (HU-31) with the real database and roles. Ends in ROLLBACK.
import { afterAll, describe, expect, it } from 'vitest';
import { SolicitudAsignacionService } from '../src/solicitudes/asignacion/solicitud-asignacion.service.js';
import { SolicitudDetalleService } from '../src/solicitudes/detalle/solicitud-detalle.service.js';
import {
  parseCambioDeEstado,
  parseCambioDeNotas,
} from '../src/solicitudes/estado/solicitud-estado.dto.js';
import { SolicitudEstadoService } from '../src/solicitudes/estado/solicitud-estado.service.js';
import { SolicitudService } from '../src/solicitudes/solicitud.service.js';
import { createSolicitudFixture } from './utils/solicitud-fixture.ts';
import { actAs, closeDatabase, inRollback, transactionOver } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;

describe('state and Notas', () => {
  it('starts, pauses with a reason, resumes and saves Notas that the programador does not notice', async () => {
    await inRollback(ADMIN, async (tx) => {
      const f = await createSolicitudFixture(tx, '_hu29');
      const solicitudes = new SolicitudService(transactionOver(tx));
      const service = new SolicitudEstadoService(solicitudes);
      const { id } = f.s1;
      await actAs(tx, 'rol_administrador', 1);
      await new SolicitudAsignacionService(solicitudes).asignar(tx, 1, id, {
        version: 1,
        encargadoId: f.d1,
      });

      await actAs(tx, 'rol_dba', f.d1);
      const cambiar = (
        version: number,
        accion: 'iniciar' | 'pendiente' | 'retomar',
        motivo?: string,
      ) =>
        service.cambiar(tx, { usuarioId: f.d1, rol: 'trabajador' }, id, {
          version,
          accion,
          ...(motivo && { motivo }),
        });
      await expect(cambiar(2, 'retomar')).rejects.toMatchObject({ kind: 'version_desactualizada' });
      let { version } = await cambiar(2, 'iniciar');
      ({ version } = await cambiar(version, 'pendiente', 'Falta la VLAN'));
      ({ version } = await cambiar(version, 'retomar'));
      const igual = await service.notas(tx, f.d1, id, { version, notas: '' });
      expect(igual.version).toBe(version);
      await service.notas(tx, f.d1, id, { version, notas: 'Secreto' });

      const fila = await tx.solicitud.findUniqueOrThrow({
        where: { id },
        select: { estado: true, notas: true },
      });
      expect(fila).toEqual({ estado: 'en_curso', notas: 'Secreto' });
      const historial = await tx.historial_solicitud.findMany({
        where: { solicitud_id: id },
        select: { evento: true, motivo: true, detalle: true },
      });
      expect(historial.filter((e) => e.evento === 'cambio_estado')).toHaveLength(3);
      expect(historial).toContainEqual({ evento: 'editada', motivo: null, detalle: 'Notas' });

      await actAs(tx, 'rol_programador', f.p1);
      const visto = await new SolicitudDetalleService().get(tx, id);
      expect(visto.historial.some((e) => e.estado === null)).toBe(false);
    });
  });

  it('refuses a body that is not valid', () => {
    expect(() => parseCambioDeEstado({ version: 1, accion: 'cancelar' })).toThrow();
    expect(() => parseCambioDeEstado({ version: 1, accion: 'toString' })).toThrow();
    expect(() => parseCambioDeEstado({ version: 1, accion: 'pendiente', motivo: ' ' })).toThrow();
    expect(() => parseCambioDeNotas({ version: 1, notas: 'x'.repeat(4001) })).toThrow();
  });
});
