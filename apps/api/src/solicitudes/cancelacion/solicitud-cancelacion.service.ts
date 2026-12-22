import { Injectable } from '@nestjs/common';
import type { Tx } from '../../prisma/transaction.service.js';
import { RegistroConflictError } from '../../prisma/database-error.js';
import { SolicitudService } from '../solicitud.service.js';
import { invalid } from '../valores.js';
import type { Cancelacion } from './solicitud-cancelacion.dto.js';

// Cancelling a solicitud (HU-25, D-140; the department, HU-32, and the effect on what was created, HU-47, D-148). `tx` is the transaction of who cancels, after
// `SolicitudAccessService.authorize(..., 'cancelar')`. The reason is demanded from Asignado on, and always to the
// department; the version that was read makes sure that it is the state the person saw. The database applies the effect
// (D-68) with `aplicar_cancelacion`, in this same transaction.
@Injectable()
export class SolicitudCancelacionService {
  constructor(private readonly solicitudes: SolicitudService) {}

  async cancelar(
    tx: Tx,
    actor: { usuarioId: number; rol: string },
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
    if ((actor.rol !== 'programador' || actual.estado !== 'solicitado') && motivo === undefined) {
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
        usuario_id: actor.usuarioId,
      },
      select: { id: true },
    });
    await tx.$executeRaw`SELECT aplicar_cancelacion(${id}::int)`;
    return cancelada;
  }
}
