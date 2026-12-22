// "Mis solicitudes" (HU-22, D-137): a row of the list, and which states are still being attended.
import { SOLICITUD_ESTADOS, type SolicitudEstado } from './solicitud-acceso.js';

export const ETIQUETA_ESTADO_SOLICITUD: Record<SolicitudEstado, string> = {
  solicitado: 'Solicitado',
  asignado: 'Asignado',
  en_curso: 'En curso',
  pendiente: 'Pendiente',
  finalizado: 'Finalizado',
  cancelado: 'Cancelado',
};

export const ESTADOS_CERRADOS: readonly SolicitudEstado[] = ['finalizado', 'cancelado'];
export const ESTADOS_VIGENTES: readonly SolicitudEstado[] = SOLICITUD_ESTADOS.filter(
  (estado) => !ESTADOS_CERRADOS.includes(estado),
);

export interface SolicitudResumen {
  id: number;
  folio: string;
  /** null when its proyecto was deleted: the programador does not see deleted ones. */
  proyecto: string | null;
  numOficio: string;
  /** The day it was sent, `YYYY-MM-DD` (America/Mazatlan). */
  fecha: string;
  estado: SolicitudEstado;
  /** null while nobody is assigned. */
  encargado: string | null;
  /** The day it was finished or cancelled. */
  cerradaEl: string | null;
}
