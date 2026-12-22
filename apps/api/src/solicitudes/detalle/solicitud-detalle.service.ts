import { Injectable } from '@nestjs/common';
import {
  dateToDateOnly,
  todayLocal,
  DETALLE_NOTAS,
  type EventoSolicitud,
  type SolicitudDetalle,
} from '@inventario/shared';
import type { Tx } from '../../prisma/transaction.service.js';

// The detail of a solicitud with its history (HU-23, HU-40, D-138). Whether it may be seen is decided before, by the
// access policy in the controller; RLS cuts the chain tarjeta → servicio → servidor virtual → IP to what was created
// for its own tarjetas. Only the columns of the screen are asked, never the Notas.
@Injectable()
export class SolicitudDetalleService {
  /** `tx` is the transaction of who asks, after `SolicitudAccessService.authorize`. */
  async get(tx: Tx, id: number): Promise<SolicitudDetalle> {
    const fila = await tx.solicitud.findUniqueOrThrow({
      where: { id },
      select: {
        id: true,
        folio: true,
        num_oficio: true,
        fecha_oficio: true,
        proyecto_nuevo_nombre: true,
        dependencia_texto: true,
        area_texto: true,
        responsable: true,
        comentarios_adicionales: true,
        estado: true,
        creado_en: true,
        cerrada_en: true,
        version: true,
        proyecto_solicitud_proyecto_idToproyecto: { select: { nombre: true } },
        usuario_solicitud_asignado_a_idTousuario: { select: { nombre_completo: true } },
        dependencia: { select: { nombre: true } },
        area: { select: { nombre: true } },
      },
    });
    return {
      id: fila.id,
      folio: fila.folio,
      version: fila.version,
      proyecto: fila.proyecto_solicitud_proyecto_idToproyecto?.nombre ?? fila.proyecto_nuevo_nombre,
      numOficio: fila.num_oficio,
      fechaOficio: fila.fecha_oficio && dateToDateOnly(fila.fecha_oficio),
      fecha: todayLocal(fila.creado_en),
      estado: fila.estado,
      encargado: fila.usuario_solicitud_asignado_a_idTousuario?.nombre_completo ?? null,
      cerradaEl: fila.cerrada_en && todayLocal(fila.cerrada_en),
      dependencia: fila.dependencia?.nombre ?? fila.dependencia_texto ?? '',
      area: fila.area?.nombre ?? fila.area_texto,
      responsable: fila.responsable,
      comentarios: fila.comentarios_adicionales,
      tarjetas: await this.tarjetas(tx, id),
      historial: await this.historial(tx, id),
    };
  }

  private async tarjetas(tx: Tx, solicitudId: number): Promise<SolicitudDetalle['tarjetas']> {
    const filas = await tx.elemento_solicitado.findMany({
      where: { solicitud_id: solicitudId, retirado_en: null },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        tipo: true,
        nombre: true,
        servicio_id: true,
        servicio: {
          select: {
            servidor_virtual: { select: { nombre: true, ip: { select: { direccion: true } } } },
          },
        },
      },
    });
    return filas.map((fila) => ({
      id: fila.id,
      tipo: fila.tipo,
      nombre: fila.nombre,
      creado: fila.servicio_id !== null,
      servicio: fila.servicio && {
        servidorVirtual: fila.servicio.servidor_virtual?.nombre ?? null,
        ip: fila.servicio.servidor_virtual?.ip?.direccion ?? null,
      },
    }));
  }

  /** The changes of state and the editions; an assignment to another person, which changes no state, is left out. */
  private async historial(tx: Tx, solicitudId: number): Promise<EventoSolicitud[]> {
    const filas = await tx.historial_solicitud.findMany({
      where: { solicitud_id: solicitudId },
      orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        evento: true,
        estado_anterior: true,
        estado_nuevo: true,
        motivo: true,
        detalle: true,
        fecha: true,
      },
    });
    return filas
      .map((fila) => ({
        fila,
        estado: fila.estado_nuevo !== fila.estado_anterior ? fila.estado_nuevo : null,
      }))
      .filter(
        ({ fila, estado }) =>
          estado !== null || (fila.evento === 'editada' && fila.detalle !== DETALLE_NOTAS),
      )
      .map(({ fila, estado }) => ({
        id: fila.id,
        estado,
        fecha: todayLocal(fila.fecha),
        motivo: estado === 'pendiente' ? fila.motivo : null,
      }));
  }
}
