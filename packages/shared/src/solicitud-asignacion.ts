// Assigning and reassigning a solicitud (HU-27, D-142).
import type { SolicitudEstado } from './solicitud-acceso.js';

/** Who can be chosen: an active user of the department, with the solicitudes that they attend now. */
export interface Encargado {
  id: number;
  nombre: string;
  carga: number;
}

export interface Asignacion {
  /** The one that was read: assigning over another one is refused. */
  version: number;
  encargadoId: number;
  /** Required to reassign. */
  motivo?: string;
}

/** `asignar` while nobody attends it; `reasignar` while somebody does; nothing once it is closed. */
export function accionDeAsignacion(estado: SolicitudEstado): 'asignar' | 'reasignar' | null {
  if (estado === 'solicitado') return 'asignar';
  if (estado === 'finalizado' || estado === 'cancelado') return null;
  return 'reasignar';
}
