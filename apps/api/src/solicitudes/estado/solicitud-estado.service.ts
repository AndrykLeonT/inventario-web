import { Injectable } from '@nestjs/common';
import {
  ACCIONES_DE_ESTADO,
  DETALLE_NOTAS,
  type CambioDeEstado,
  type CambioDeNotas,
} from '@inventario/shared';
import { RegistroConflictError } from '../../prisma/database-error.js';
import type { Tx } from '../../prisma/transaction.service.js';
import { SolicitudService } from '../solicitud.service.js';

const CAMBIO = 'La solicitud cambió, recarga.';

export interface Resultado {
  id: number;
  version: number;
}

// Starting, leaving pendiente and resuming (HU-29), and the Notas (HU-31), D-144. `tx` is the transaction of who does
// it, after `SolicitudAccessService.authorize`. Both are written in the history of the solicitud.
@Injectable()
export class SolicitudEstadoService {
  constructor(private readonly solicitudes: SolicitudService) {}

  async cambiar(
    tx: Tx,
    usuarioId: number,
    id: number,
    { version, accion, motivo }: CambioDeEstado,
  ): Promise<Resultado> {
    const { desde, hacia } = ACCIONES_DE_ESTADO[accion];
    const actual = await tx.solicitud.findUniqueOrThrow({
      where: { id },
      select: { estado: true, version: true },
    });
    if (actual.version !== version || actual.estado !== desde) {
      throw new RegistroConflictError('version_desactualizada', CAMBIO);
    }
    const cambiada = await this.solicitudes.updateInTransaction(tx, id, version, { estado: hacia });
    await tx.historial_solicitud.create({
      data: {
        solicitud_id: id,
        evento: 'cambio_estado',
        estado_anterior: desde,
        estado_nuevo: hacia,
        motivo: accion === 'pendiente' ? (motivo ?? null) : null,
        usuario_id: usuarioId,
      },
      select: { id: true },
    });
    return cambiada;
  }

  async notas(
    tx: Tx,
    usuarioId: number,
    id: number,
    { version, notas }: CambioDeNotas,
  ): Promise<Resultado> {
    const actual = await tx.solicitud.findUniqueOrThrow({
      where: { id },
      select: { estado: true, version: true, notas: true },
    });
    if (actual.version !== version) {
      throw new RegistroConflictError('version_desactualizada', CAMBIO);
    }
    if ((actual.notas ?? '') === notas) return { id, version };
    const guardada = await this.solicitudes.notasInTransaction(tx, id, version, notas || null);
    await tx.historial_solicitud.create({
      data: {
        solicitud_id: id,
        evento: 'editada',
        estado_anterior: actual.estado,
        estado_nuevo: actual.estado,
        detalle: DETALLE_NOTAS,
        usuario_id: usuarioId,
      },
      select: { id: true },
    });
    return guardada;
  }
}
