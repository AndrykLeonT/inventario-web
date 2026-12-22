// The detail of my solicitud (HU-23) with its history of states (HU-40), D-138. Never the Notas.
import type { SolicitudResumen } from './solicitud-listado.js';
import type { SolicitudEstado } from './solicitud-acceso.js';
import type { TipoTarjeta } from './solicitud-alta.js';

export interface TarjetaDetalle {
  id: number;
  tipo: TipoTarjeta;
  nombre: string;
  /** Whether the DBA already created its servicio. */
  creado: boolean;
  /** What was created; null while it is not, or if it is not there anymore. */
  servicio: { servidorVirtual: string | null; ip: string | null } | null;
}

export interface EventoSolicitud {
  id: number;
  /** The state it went to; null when it was only edited. */
  estado: SolicitudEstado | null;
  /** `YYYY-MM-DD` (America/Mazatlan). */
  fecha: string;
  /** Only why it is pendiente. */
  motivo: string | null;
}

export interface SolicitudDetalle extends SolicitudResumen {
  /** To edit or cancel what was read (HU-24, HU-25). */
  version: number;
  fechaOficio: string | null;
  dependencia: string;
  area: string | null;
  responsable: string;
  comentarios: string | null;
  tarjetas: TarjetaDetalle[];
  /** The oldest first. */
  historial: EventoSolicitud[];
}
