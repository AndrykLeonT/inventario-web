// The «Panel de indicadores» of the inventory (HU-37, D-73, D-87, D-154). The numbers are calculated when asked.

export interface BarraIndicador {
  /** The value of the catalog; null are the aplicaciones without one («Sin especificar»). */
  id: number | null;
  nombre: string;
  total: number;
}

export interface Indicadores {
  /** Active and inactive, never the eliminated ones (P-69). */
  totalAplicaciones: number;
  /** Aplicaciones deployed in «Contenedores». */
  enContenedores: number;
  /** Aplicaciones with «campos pendientes» (HU-18). */
  incompletas: number;
  porDespliegue: BarraIndicador[];
  porCriticidad: BarraIndicador[];
}

/** Rounded share of the total, 0 when there is nothing. */
export const porcentaje = (parte: number, total: number): number =>
  total === 0 ? 0 : Math.round((parte / total) * 100);

/** The states that the card «Solicitudes» counts, in the order of the flow (HU-41). */
export type EstadoConIndicador = 'solicitado' | 'asignado' | 'en_curso' | 'pendiente';

/** The card «Solicitudes» of the panel, only for the administrador (HU-41, D-155). */
export interface IndicadoresSolicitudes {
  porEstado: { estado: EstadoConIndicador; total: number }[];
  /** The active users of the department, also with none; `activo` is false only for one that still attends some. */
  porEncargado: { id: number; nombre: string; activo: boolean; total: number }[];
}
