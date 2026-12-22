import { Injectable } from '@nestjs/common';
import type { Tx } from '../../prisma/transaction.service.js';
import { RegistroConflictError } from '../../prisma/database-error.js';
import { SolicitudService } from '../solicitud.service.js';
import { invalid } from '../valores.js';
import type { Cancelacion } from './solicitud-cancelacion.dto.js';

// Cancelling a solicitud (HU-25, D-140). `tx` is the transaction of who cancels, after
// `SolicitudAccessService.authorize(..., 'cancelar')`. The reason is demanded from Asignado on, and the version that was
// read makes sure that it is the state the person saw. The effect on what was created for it (D-68) is HU-47.
@Injectable()
export class SolicitudCancelacionService {
  constructor(private readonly solicitudes: SolicitudService) {}

  async cancelar(
    tx: Tx,
    usuarioId: number,
    id: number,
    { version, motivo }: Cancelacion,
  ): Promise<{ id: number; version: number }> {
    const actual = await tx.solicitud.findUniqueOrThrow({
      where: { id },
      select: { estado: true, version: true },
    });
    if (actual.version !== version) {
      throw new RegistroConflictError('version_desactualizada', 'La solicitud cambió, recarga.');
    }
    if (actual.estado !== 'solicitado' && motivo === undefined) {
      throw invalid('motivo', 'Escribe el motivo de la cancelación.');
    }
    const cancelada = await this.solicitudes.updateInTransaction(tx, id, version, {
      estado: 'cancelado',
    });
    await tx.historial_solicitud.create({
      data: {
        solicitud_id: id,
        evento: 'cancelada',
        estado_anterior: actual.estado,
        estado_nuevo: 'cancelado',
        motivo: motivo ?? null,
        usuario_id: usuarioId,
      },
      select: { id: true },
    });
    return cancelada;
  }
}
