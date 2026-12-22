import { Injectable } from '@nestjs/common';
import { todayLocal, type SolicitudResumen } from '@inventario/shared';
import { contextOf } from '../../auth/current-user.js';
import type { SessionUser } from '../../auth/session.service.js';
import { TransactionService } from '../../prisma/transaction.service.js';
import type { SolicitudScope } from '../solicitud-access.service.js';

// The list of solicitudes (HU-22, D-137). Which rows come is decided by the access policy (`scope`), and the database
// cuts them again with RLS. Only the columns of the list are asked, never the Notas.
@Injectable()
export class SolicitudListadoService {
  constructor(private readonly transaction: TransactionService) {}

  list(actor: SessionUser, where: SolicitudScope['where']): Promise<SolicitudResumen[]> {
    return this.transaction.run(contextOf(actor), async (tx) => {
      const filas = await tx.solicitud.findMany({
        where,
        orderBy: [{ creado_en: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          folio: true,
          num_oficio: true,
          proyecto_nuevo_nombre: true,
          estado: true,
          creado_en: true,
          cerrada_en: true,
          proyecto_solicitud_proyecto_idToproyecto: { select: { nombre: true } },
          usuario_solicitud_asignado_a_idTousuario: { select: { nombre_completo: true } },
        },
      });
      return filas.map((fila) => ({
        id: fila.id,
        folio: fila.folio,
        proyecto:
          fila.proyecto_solicitud_proyecto_idToproyecto?.nombre ?? fila.proyecto_nuevo_nombre,
        numOficio: fila.num_oficio,
        fecha: todayLocal(fila.creado_en),
        estado: fila.estado,
        encargado: fila.usuario_solicitud_asignado_a_idTousuario?.nombre_completo ?? null,
        cerradaEl: fila.cerrada_en && todayLocal(fila.cerrada_en),
      }));
    });
  }
}
