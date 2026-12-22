import { ForbiddenException, Injectable } from '@nestjs/common';
import {
  ACCIONES_DE_ESTADO,
  DETALLE_NOTAS,
  type CambioDeEstado,
  type CambioDeNotas,
} from '@inventario/shared';
import { FieldsException } from '../../errors/fields.exception.js';
import { RegistroConflictError } from '../../prisma/database-error.js';
import type { Tx } from '../../prisma/transaction.service.js';
import { faltantes } from '../atencion/faltantes.js';
import { SolicitudService } from '../solicitud.service.js';

const CAMBIO = 'La solicitud cambió, recarga.';

export interface Resultado {
  id: number;
  version: number;
}

// Starting, leaving pendiente and resuming (HU-29), the Notas (HU-31), D-144, and finishing and reopening (HU-30.2,
// HU-42, D-147). `tx` is the transaction of who does
// it, after `SolicitudAccessService.authorize`. Both are written in the history of the solicitud.
@Injectable()
export class SolicitudEstadoService {
  constructor(private readonly solicitudes: SolicitudService) {}

  async cambiar(
    tx: Tx,
    actor: { usuarioId: number; rol: string },
    id: number,
    { version, accion, motivo, encargadoId }: CambioDeEstado,
  ): Promise<Resultado> {
    const { usuarioId } = actor;
    const { desde, hacia } = ACCIONES_DE_ESTADO[accion];
    const actual = await tx.solicitud.findUniqueOrThrow({
      where: { id },
      select: {
        estado: true,
        version: true,
        asignado_a_id: true,
        usuario_solicitud_asignado_a_idTousuario: { select: { activo: true } },
      },
    });
    if (actual.version !== version || actual.estado !== desde) {
      throw new RegistroConflictError('version_desactualizada', CAMBIO);
    }
    if (accion === 'finalizar') await this.exigirCompleta(tx, id);
    let nuevo: number | undefined;
    if (accion === 'reabrir') {
      nuevo = this.nuevoEncargado(
        actor.rol,
        actual.usuario_solicitud_asignado_a_idTousuario?.activo === false,
        encargadoId,
      );
    }
    const cambiada =
      nuevo === undefined
        ? await this.solicitudes.updateInTransaction(tx, id, version, { estado: hacia })
        : await this.solicitudes.reopenInTransaction(tx, id, version, nuevo);
    await tx.historial_solicitud.create({
      data: {
        solicitud_id: id,
        evento: accion === 'reabrir' ? 'reabierta' : 'cambio_estado',
        estado_anterior: desde,
        estado_nuevo: hacia,
        motivo: accion === 'pendiente' || accion === 'reabrir' ? (motivo ?? null) : null,
        usuario_id: usuarioId,
      },
      select: { id: true },
    });
    if (nuevo !== undefined) {
      // As any reassignment, so the history says from whom to whom and the date of assignment is this one
      await tx.historial_solicitud.create({
        data: {
          solicitud_id: id,
          evento: 'reasignada',
          estado_anterior: hacia,
          estado_nuevo: hacia,
          asignado_anterior_id: actual.asignado_a_id,
          asignado_nuevo_id: nuevo,
          usuario_id: usuarioId,
        },
        select: { id: true },
      });
    }
    return cambiada;
  }

  private async exigirCompleta(tx: Tx, id: number): Promise<void> {
    const pendientes = await faltantes(tx, id);
    if (pendientes.length === 0) return;
    const mensaje = `Faltan elementos para finalizar: ${pendientes.join('; ')}.`;
    throw new FieldsException(400, 'invalid_request', mensaje, { accion: mensaje });
  }

  /** Only when who attended it is inactive, and then only the administrador, who says who takes it. */
  private nuevoEncargado(rol: string, inactivo: boolean, encargadoId?: number): number | undefined {
    const invalido = (mensaje: string) =>
      new FieldsException(400, 'invalid_request', mensaje, { encargadoId: mensaje });
    if (!inactivo) {
      if (encargadoId !== undefined) throw invalido('El encargado sigue activo.');
      return undefined;
    }
    if (rol !== 'administrador') {
      throw new ForbiddenException('El encargado está inactivo: solo el administrador la reabre.');
    }
    if (encargadoId === undefined) throw invalido('Elige al nuevo encargado.');
    return encargadoId;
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
