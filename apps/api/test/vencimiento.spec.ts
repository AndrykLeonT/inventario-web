// The fecha de vencimiento in the inventory (HU-46) and what is about to expire (HT-10), with the real database and
// roles. Ends in ROLLBACK.
import { dateOnlyToDate, todayLocal, tomorrowLocal } from '@inventario/shared';
import { afterAll, describe, expect, it } from 'vitest';
import type { SessionUser } from '../src/auth/session.service.js';
import { parseAltaDto } from '../src/inventario/alta/alta.dto.js';
import { AltaService } from '../src/inventario/alta/alta.service.js';
import { PorVencerService } from '../src/inventario/por-vencer/por-vencer.service.js';
import { closeDatabase, inRollback, transactionOver } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;
const actor = { usuarioId: 1, rol: 'administrador' } as SessionUser;

describe('fecha de vencimiento', () => {
  it('is saved, refused if it is not after today, and listed with its color', async () => {
    await inRollback(ADMIN, async (tx) => {
      const alta = new AltaService(transactionOver(tx));
      const crear = (nombre: string, fechaVencimiento?: string) =>
        alta.crear(
          actor,
          parseAltaDto('proyecto', {
            nombre,
            dependencia: { nombre: 'Dep HU-46' },
            activo: true,
            ...(fechaVencimiento && { fechaVencimiento }),
          }),
        );
      await expect(crear('Hoy HU-46', todayLocal())).rejects.toMatchObject({ status: 400 });
      const manana = await crear('Manana HU-46', tomorrowLocal());
      const indefinido = await crear('Sin fecha HU-46');

      const fila = await tx.proyecto.findUniqueOrThrow({
        where: { id: manana.id },
        select: { fecha_vencimiento: true },
      });
      expect(fila.fecha_vencimiento).toEqual(dateOnlyToDate(tomorrowLocal()));

      const lista = await new PorVencerService(transactionOver(tx)).list(actor);
      expect(lista.find((r) => r.entidad === 'proyecto' && r.id === manana.id)).toMatchObject({
        color: 'rojo',
        solicitudCancelada: false,
        proyecto: null,
        solicito: null,
      });
      expect(lista.some((r) => r.entidad === 'proyecto' && r.id === indefinido.id)).toBe(false);
    });
  });
});
