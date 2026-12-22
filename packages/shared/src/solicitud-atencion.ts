// The screens of who attends solicitudes: my assignments (HU-28) and the detail of the department (HU-54), D-143.
import type { SolicitudEstado } from './solicitud-acceso.js';
import type { TipoTarjeta } from './solicitud-alta.js';

export interface SolicitudAsignada {
  id: number;
  folio: string;
  proyecto: string;
  programador: string;
  numOficio: string;
  estado: SolicitudEstado;
  /** Days `YYYY-MM-DD`; null when it has not happened. */
  fechaAsignacion: string | null;
  /** `HH:mm` of that day. */
  horaAsignacion: string | null;
  fechaInicio: string | null;
  /** Why it is pendiente; null in any other state. */
  motivo: string | null;
}

export type EventoHistorial =
  | 'creada'
  | 'editada'
  | 'asignada'
  | 'reasignada'
  | 'cambio_estado'
  | 'reabierta'
  | 'elemento_creado'
  | 'cancelada';

export const ETIQUETA_EVENTO: Record<EventoHistorial, string> = {
  creada: 'Creada',
  editada: 'Editada',
  asignada: 'Asignada',
  reasignada: 'Reasignada',
  cambio_estado: 'Cambio de estado',
  reabierta: 'Reabierta',
  elemento_creado: 'Elemento creado',
  cancelada: 'Cancelada',
};

export interface FilaHistorial {
  id: number;
  /** Instant in ISO 8601. */
  fecha: string;
  usuario: string;
  evento: EventoHistorial;
  estadoAnterior: SolicitudEstado | null;
  estadoNuevo: SolicitudEstado | null;
  /** The reason, what was written of the event and, if who attends changed, from whom to whom. */
  detalle: string | null;
}

export interface ElementoAtencion {
  id: number;
  tipo: TipoTarjeta;
  nombre: string;
  fechaVencimiento: string | null;
  /** What the programador filled in, with its label. */
  datos: { etiqueta: string; valor: string }[];
  /** The one that was created for it; null while it is not. */
  servicioId: number | null;
}

export interface SolicitudAtencion {
  id: number;
  folio: string;
  version: number;
  estado: SolicitudEstado;
  programador: string;
  encargado: string | null;
  encargadoId: number | null;
  numOficio: string;
  fechaOficio: string | null;
  dependencia: string;
  area: string | null;
  responsable: string;
  comentarios: string | null;
  notas: string | null;
  proyecto: { nombre: string; nuevo: boolean; id: number | null };
  /** The day it was sent. */
  fecha: string;
  fechaAsignacion: string | null;
  fechaInicio: string | null;
  cerradaEl: string | null;
  /** The reason and who wrote it, while it is pendiente or once cancelled. */
  aviso: { motivo: string; usuario: string; fecha: string } | null;
  editadaDespuesDeAsignar: boolean;
  /** Someone else's, opened from what was created for it (HU-52): no actions, no Notas and no history. */
  soloLectura: boolean;
  /** Who attends it can no longer work: reopening it needs another one. */
  encargadoInactivo: boolean;
  /** What keeps it from being finished (D-59); empty when nothing does. */
  faltantes: string[];
  elementos: ElementoAtencion[];
  /** The oldest first. */
  historial: FilaHistorial[];
}
