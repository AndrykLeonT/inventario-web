import { Injectable } from '@nestjs/common';
import {
  dateToDateOnly,
  todayLocal,
  type ElementoAtencion,
  type SolicitudAtencion,
} from '@inventario/shared';
import type { Tx } from '../../prisma/transaction.service.js';
import { faltantes } from './faltantes.js';
import { hitos } from './fechas.js';

/** `datos_solicitados` of a tarjeta, in the order of the screen: key → label, and its catalog if it is an id. */
const CAMPOS: [clave: string, etiqueta: string, catalogo?: string][] = [
  ['tipo_componente_id', 'Tipo de componente', 'tipo_componente'],
  ['arquitectura_id', 'Arquitectura', 'arquitectura'],
  ['despliegue_id', 'Despliegue', 'despliegue'],
  ['criticidad_id', 'Criticidad', 'criticidad'],
  ['estilo_id', 'Estilo de la API', 'estilo_api'],
  ['version_api', 'Versión de la API'],
  ['lenguaje_framework', 'Lenguaje o framework'],
  ['version_lenguaje', 'Versión del lenguaje'],
  ['motor', 'Motor'],
  ['version', 'Versión del motor'],
  ['usuario_bd', 'Usuario de la base de datos'],
  ['puerto', 'Puerto'],
  ['notas', 'Notas'],
];

type CatalogoDelegate = {
  findUnique(args: {
    where: { id: number };
    select: { nombre: true };
  }): Promise<{ nombre: string } | null>;
};

// The detail of a solicitud for who attends it (HU-54, D-143), with its history (HU-34) and its Notas. Whether it may
// be opened is decided before, in the controller.
// Read-only (HU-52) leaves out the Notas and the history.
@Injectable()
export class SolicitudAtencionService {
  async get(tx: Tx, id: number, soloLectura = false): Promise<SolicitudAtencion> {
    const fila = await tx.solicitud.findUniqueOrThrow({
      where: { id },
      select: {
        id: true,
        folio: true,
        version: true,
        estado: true,
        num_oficio: true,
        fecha_oficio: true,
        proyecto_id: true,
        proyecto_nuevo_nombre: true,
        dependencia_texto: true,
        area_texto: true,
        responsable: true,
        comentarios_adicionales: true,
        notas: true,
        creado_en: true,
        cerrada_en: true,
        creado_por_id: true,
        asignado_a_id: true,
        proyecto_solicitud_proyecto_idToproyecto: { select: { nombre: true } },
        usuario_solicitud_asignado_a_idTousuario: {
          select: { nombre_completo: true, activo: true },
        },
        usuario_solicitud_creado_por_idTousuario: { select: { nombre_completo: true } },
        dependencia: { select: { nombre: true } },
        area: { select: { nombre: true } },
      },
    });
    const historial = await tx.historial_solicitud.findMany({
      where: { solicitud_id: id },
      orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        evento: true,
        estado_anterior: true,
        estado_nuevo: true,
        motivo: true,
        detalle: true,
        fecha: true,
        usuario_id: true,
        usuario_historial_solicitud_usuario_idTousuario: { select: { nombre_completo: true } },
        usuario_historial_solicitud_asignado_anterior_idTousuario: {
          select: { nombre_completo: true },
        },
        usuario_historial_solicitud_asignado_nuevo_idTousuario: {
          select: { nombre_completo: true },
        },
      },
    });
    const { fechaAsignacion, fechaInicio, pausa } = hitos(fila.estado, historial);
    const motivado =
      fila.estado === 'pendiente'
        ? pausa
        : fila.estado === 'cancelado'
          ? historial.findLast((e) => e.evento === 'cancelada')
          : undefined;
    const primeraAsignacion = historial.findIndex((e) => e.evento === 'asignada');
    return {
      id: fila.id,
      folio: fila.folio,
      version: fila.version,
      estado: fila.estado,
      programador: fila.usuario_solicitud_creado_por_idTousuario.nombre_completo,
      encargado: fila.usuario_solicitud_asignado_a_idTousuario?.nombre_completo ?? null,
      encargadoId: fila.asignado_a_id,
      encargadoInactivo: fila.usuario_solicitud_asignado_a_idTousuario?.activo === false,
      faltantes: await faltantes(tx, id),
      numOficio: fila.num_oficio,
      fechaOficio: fila.fecha_oficio && dateToDateOnly(fila.fecha_oficio),
      dependencia: fila.dependencia?.nombre ?? fila.dependencia_texto ?? '',
      area: fila.area?.nombre ?? fila.area_texto,
      responsable: fila.responsable,
      comentarios: fila.comentarios_adicionales,
      notas: soloLectura ? null : fila.notas,
      soloLectura,
      proyecto: {
        nombre:
          fila.proyecto_solicitud_proyecto_idToproyecto?.nombre ?? fila.proyecto_nuevo_nombre ?? '',
        nuevo: fila.proyecto_nuevo_nombre !== null,
        id: fila.proyecto_id,
      },
      fecha: todayLocal(fila.creado_en),
      fechaAsignacion,
      fechaInicio,
      cerradaEl: fila.cerrada_en && todayLocal(fila.cerrada_en),
      aviso: motivado?.motivo
        ? {
            motivo: motivado.motivo,
            usuario: motivado.usuario_historial_solicitud_usuario_idTousuario.nombre_completo,
            fecha: todayLocal(motivado.fecha),
          }
        : null,
      editadaDespuesDeAsignar:
        primeraAsignacion >= 0 &&
        historial
          .slice(primeraAsignacion)
          .some((e) => e.evento === 'editada' && e.usuario_id === fila.creado_por_id),
      elementos: await this.elementos(tx, id),
      historial: (soloLectura ? [] : historial).map((e) => {
        const anterior = e.usuario_historial_solicitud_asignado_anterior_idTousuario;
        const nuevo = e.usuario_historial_solicitud_asignado_nuevo_idTousuario;
        const cambio =
          nuevo &&
          `Encargado: ${anterior ? `${anterior.nombre_completo} → ` : ''}${nuevo.nombre_completo}`;
        return {
          id: e.id,
          fecha: e.fecha.toISOString(),
          usuario: e.usuario_historial_solicitud_usuario_idTousuario.nombre_completo,
          evento: e.evento,
          estadoAnterior: e.estado_anterior,
          estadoNuevo: e.estado_nuevo,
          detalle: [cambio, e.motivo, e.detalle].filter(Boolean).join('. ') || null,
        };
      }),
    };
  }

  private async elementos(tx: Tx, solicitudId: number): Promise<ElementoAtencion[]> {
    const filas = await tx.elemento_solicitado.findMany({
      where: { solicitud_id: solicitudId, retirado_en: null },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        tipo: true,
        nombre: true,
        fecha_vencimiento: true,
        datos_solicitados: true,
        servicio_id: true,
      },
    });
    const elementos: ElementoAtencion[] = [];
    for (const fila of filas) {
      const guardado = (fila.datos_solicitados ?? {}) as Record<string, unknown>;
      const datos: ElementoAtencion['datos'] = [];
      for (const [clave, etiqueta, catalogo] of CAMPOS) {
        const valor = guardado[clave];
        if (valor === undefined || valor === null || valor === '') continue;
        if (!catalogo) {
          datos.push({ etiqueta, valor: String(valor) });
          continue;
        }
        const delegate = tx[catalogo as 'criticidad'] as unknown as CatalogoDelegate;
        const registro = await delegate.findUnique({
          where: { id: Number(valor) },
          select: { nombre: true },
        });
        if (registro) datos.push({ etiqueta, valor: registro.nombre });
      }
      if (guardado['resto_a_cargo_del_dba'] === true) {
        datos.push({ etiqueta: 'Resto de la configuración', valor: 'A cargo del DBA' });
      }
      elementos.push({
        id: fila.id,
        tipo: fila.tipo,
        nombre: fila.nombre,
        fechaVencimiento: fila.fecha_vencimiento && dateToDateOnly(fila.fecha_vencimiento),
        datos,
        servicioId: fila.servicio_id,
      });
    }
    return elementos;
  }
}
