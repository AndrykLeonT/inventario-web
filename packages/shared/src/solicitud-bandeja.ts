// The tray of the administrador (HU-26, D-141): every solicitud, with its filters and pages.
import type { TamanoPagina } from './listados.js';
import type { SolicitudEstado } from './solicitud-acceso.js';

export interface BandejaConsulta {
  estado?: SolicitudEstado;
  /** The id of who attends it. */
  encargado?: number;
  /** The id of who created it. */
  programador?: number;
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
  estado: SolicitudEstado;
  encargado: string | null;
  encargadoId: number | null;
  version: number;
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
