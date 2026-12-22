import { Injectable } from '@nestjs/common';
import {
  accionDeAsignacion,
  ESTADOS_VIGENTES,
  type Asignacion,
  type Encargado,
} from '@inventario/shared';
import { RegistroConflictError } from '../../prisma/database-error.js';
import type { Tx } from '../../prisma/transaction.service.js';
import { SolicitudService } from '../solicitud.service.js';
import { invalid } from '../valores.js';

const DEL_DEPARTAMENTO = { activo: true, rol: { in: ['trabajador', 'administrador'] } } as const;

// Assigning and reassigning (HU-27, D-142). `tx` is the transaction of who assigns, after
// `SolicitudAccessService.authorize(..., 'asignar')`. The solicitud goes (back) to Asignado and it is written in its
// history. The database also refuses someone who is not an active user of the department (trigger validar_asignado).
@Injectable()
export class SolicitudAsignacionService {
  constructor(private readonly solicitudes: SolicitudService) {}

  /** The active users of the department, each with the solicitudes that they attend now. */
  async encargados(tx: Tx): Promise<Encargado[]> {
    const usuarios = await tx.usuario.findMany({
      where: { ...DEL_DEPARTAMENTO, rol: { in: [...DEL_DEPARTAMENTO.rol.in] } },
      select: {
        id: true,
        nombre_completo: true,
        _count: {
          select: {
            solicitud_solicitud_asignado_a_idTousuario: {
              where: { estado: { in: [...ESTADOS_VIGENTES] } },
            },
          },
        },
      },
      orderBy: { nombre_completo: 'asc' },
    });
    return usuarios.map((u) => ({
      id: u.id,
      nombre: u.nombre_completo,
      carga: u._count.solicitud_solicitud_asignado_a_idTousuario,
    }));
  }

  async asignar(
    tx: Tx,
    usuarioId: number,
    id: number,
    { version, encargadoId, motivo }: Asignacion,
  ): Promise<{ id: number; version: number }> {
    const actual = await tx.solicitud.findUniqueOrThrow({
      where: { id },
      select: { estado: true, version: true, asignado_a_id: true },
    });
    if (actual.version !== version) {
      throw new RegistroConflictError('version_desactualizada', 'La solicitud cambió, recarga.');
    }
    const reasignar = accionDeAsignacion(actual.estado) === 'reasignar';
    if (reasignar && motivo === undefined) {
      throw invalid('motivo', 'Escribe el motivo de la reasignación.');
    }
    if (actual.asignado_a_id === encargadoId) {
      throw invalid('encargadoId', 'Elige a una persona distinta.');
    }
    const elegible = await tx.usuario.findFirst({
      where: { id: encargadoId, activo: true, rol: { in: [...DEL_DEPARTAMENTO.rol.in] } },
      select: { id: true },
    });
    if (!elegible) throw invalid('encargadoId', 'Elige a un usuario activo del departamento.');

    const asignada = await this.solicitudes.assignInTransaction(tx, id, version, encargadoId);
    await tx.historial_solicitud.create({
      data: {
        solicitud_id: id,
        evento: reasignar ? 'reasignada' : 'asignada',
        estado_anterior: actual.estado,
        estado_nuevo: 'asignado',
        asignado_anterior_id: actual.asignado_a_id,
        asignado_nuevo_id: encargadoId,
        motivo: reasignar ? (motivo ?? null) : null,
        usuario_id: usuarioId,
      },
      select: { id: true },
    });
    return asignada;
  }
}
