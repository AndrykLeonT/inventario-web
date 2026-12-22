// Creating in the inventory what a solicitud asks (HU-44.2, HU-30.1), D-146.
import type { ValoresEdicion } from './edicion.js';

export const ENTIDADES_CON_ORIGEN = ['proyecto', 'aplicacion', 'api', 'base_datos'] as const;
export type EntidadConOrigen = (typeof ENTIDADES_CON_ORIGEN)[number];

export const esEntidadConOrigen = (valor: string): valor is EntidadConOrigen =>
  (ENTIDADES_CON_ORIGEN as readonly string[]).includes(valor);

/** What goes with the alta when it is for a solicitud; a proyecto has no tarjeta. */
export interface OrigenAlta {
  solicitudId: number;
  tarjetaId?: number;
}

export interface OpcionDeOrigen {
  /** null for the proyecto nuevo. */
  tarjetaId: number | null;
  nombre: string;
  /** What the form starts with. */
  prellenado: ValoresEdicion;
  /** The one of the tarjeta, copied to what is created; null = indefinido. */
  fechaVencimiento: string | null;
  /** It had one that is not after today anymore: it is not copied. */
  vencimientoPasado: boolean;
}

export interface SolicitudParaCrear {
  id: number;
  folio: string;
  opciones: OpcionDeOrigen[];
  /** Why there is nothing to choose yet. */
  aviso: string | null;
}
