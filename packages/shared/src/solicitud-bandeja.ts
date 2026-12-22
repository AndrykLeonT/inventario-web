// The tray of the administrador (HU-26, D-141) and the archive of the closed ones (HU-33, D-149), with their filters and
// pages. In the archive `desde` and `hasta` are of the day it was closed.
import type { TamanoPagina } from './listados.js';
import type { SolicitudEstado } from './solicitud-acceso.js';

export interface BandejaConsulta {
  estado?: SolicitudEstado;
  /** The id of who attends it. */
  encargado?: number;
  /** The id of who created it. */
  programador?: number;
  /** Part of the folio, of the name of the proyecto or of who created it. */
  buscar?: string;
  /** Part of the name of the proyecto, existing or new. */
  proyecto?: string;
  /** Days it was sent, `YYYY-MM-DD`, both included. */
  desde?: string;
  hasta?: string;
  pagina?: number;
  tamano?: TamanoPagina;
}

export interface BandejaFila {
  id: number;
  folio: string;
  proyecto: string;
  programador: string;
  numOficio: string;
  /** The day it was sent. */
  fecha: string;
  /** The time it was sent, `HH:mm`. */
  hora: string;
  estado: SolicitudEstado;
  encargado: string | null;
  encargadoId: number | null;
  version: number;
  /** The day it was finished or cancelled; null while it is open. */
  cerradaEl: string | null;
}

export interface BandejaRespuesta {
  filas: BandejaFila[];
  total: number;
  pagina: number;
  tamano: TamanoPagina;
  truncado: boolean;
}

export interface BandejaOpciones {
  encargados: { id: number; nombre: string }[];
  programadores: { id: number; nombre: string }[];
}
