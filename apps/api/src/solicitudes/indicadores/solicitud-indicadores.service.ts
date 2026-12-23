import { Injectable } from '@nestjs/common';
import type { EstadoConIndicador, IndicadoresSolicitudes } from '@inventario/shared';
import { contextOf } from '../../auth/current-user.js';
import type { SessionUser } from '../../auth/session.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { TransactionService } from '../../prisma/transaction.service.js';

const CON_ENCARGADO = ['asignado', 'en_curso', 'pendiente'] as const;
const ESTADOS: readonly EstadoConIndicador[] = ['solicitado', ...CON_ENCARGADO];

// How many solicitudes are open in each state and how many each encargado attends (HU-41, D-155). The load is the same
// that is shown when assigning (D-142): Asignado, En curso and Pendiente.
@Injectable()
export class SolicitudIndicadoresService {
  constructor(private readonly transaction: TransactionService) {}

  /** `alcance` is what the access policy lets `actor` list. */
  async obtener(
    actor: SessionUser,
    alcance: Prisma.solicitudWhereInput,
  ): Promise<IndicadoresSolicitudes> {
    return this.transaction.run(contextOf(actor), async (tx) => {
      const estados = await tx.solicitud.groupBy({
        by: ['estado'],
        where: { AND: [alcance, { estado: { in: [...ESTADOS] } }] },
        _count: { _all: true },
      });
      const cargas = await tx.solicitud.groupBy({
        by: ['asignado_a_id'],
        where: { AND: [alcance, { estado: { in: [...CON_ENCARGADO] } }] },
        _count: { _all: true },
      });
      const carga = new Map(cargas.map((c) => [c.asignado_a_id, c._count._all]));
      // Who is no longer of the department is listed only while they still attend something, so that the numbers add up
      const usuarios = await tx.usuario.findMany({
        where: {
          OR: [
            { activo: true, rol: { not: 'programador' } },
            { id: { in: [...carga.keys()].filter((id) => id !== null) } },
          ],
        },
        select: { id: true, nombre_completo: true, activo: true, rol: true },
        orderBy: [{ nombre_completo: 'asc' }, { id: 'asc' }],
      });

      return {
        porEstado: ESTADOS.map((estado) => ({
          estado,
          total: estados.find((e) => e.estado === estado)?._count._all ?? 0,
        })),
        porEncargado: usuarios
          .map((u) => ({
            id: u.id,
            nombre: u.nombre_completo,
            activo: u.activo && u.rol !== 'programador',
            total: carga.get(u.id) ?? 0,
          }))
          // stable: the ones with the same load stay in the order of the name
          .toSorted((a, b) => b.total - a.total),
      };
    });
  }
}
