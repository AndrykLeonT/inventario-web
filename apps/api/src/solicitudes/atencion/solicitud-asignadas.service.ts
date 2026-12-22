import { Injectable } from '@nestjs/common';
import { ESTADOS_VIGENTES, type SolicitudAsignada } from '@inventario/shared';
import { contextOf } from '../../auth/current-user.js';
import type { SessionUser } from '../../auth/session.service.js';
import { TransactionService } from '../../prisma/transaction.service.js';
import type { SolicitudScope } from '../solicitud-access.service.js';
import { hitos } from './fechas.js';

// My assignments (HU-28, D-143): the ones that are open and that I attend, whatever the role could see besides.
@Injectable()
export class SolicitudAsignadasService {
  constructor(private readonly transaction: TransactionService) {}

  list(actor: SessionUser, scope: SolicitudScope['where']): Promise<SolicitudAsignada[]> {
    return this.transaction.run(contextOf(actor), async (tx) => {
      const filas = await tx.solicitud.findMany({
        where: {
          AND: [scope, { asignado_a_id: actor.usuarioId, estado: { in: [...ESTADOS_VIGENTES] } }],
        },
        orderBy: [{ creado_en: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          folio: true,
          num_oficio: true,
          estado: true,
          proyecto_nuevo_nombre: true,
          proyecto_solicitud_proyecto_idToproyecto: { select: { nombre: true } },
          usuario_solicitud_creado_por_idTousuario: { select: { nombre_completo: true } },
          historial_solicitud: {
            orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
            select: {
              evento: true,
              estado_anterior: true,
              estado_nuevo: true,
              motivo: true,
              fecha: true,
            },
          },
        },
      });
      return filas.map((fila) => {
        const { fechaAsignacion, horaAsignacion, fechaInicio, pausa } = hitos(
          fila.estado,
          fila.historial_solicitud,
        );
        return {
          id: fila.id,
          folio: fila.folio,
          proyecto:
            fila.proyecto_solicitud_proyecto_idToproyecto?.nombre ??
            fila.proyecto_nuevo_nombre ??
            '',
          programador: fila.usuario_solicitud_creado_por_idTousuario.nombre_completo,
          numOficio: fila.num_oficio,
          estado: fila.estado,
          fechaAsignacion,
          horaAsignacion,
          fechaInicio,
          motivo: fila.estado === 'pendiente' ? (pausa?.motivo ?? null) : null,
        };
      });
    });
  }
}
