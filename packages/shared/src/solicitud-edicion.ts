// Editing my solicitud (HU-24, D-139): what is read to fill the three steps and what is sent to save them.
import type {
  CatalogosSolicitud,
  DatosGeneralesSolicitud,
  TarjetaSolicitada,
} from './solicitud-alta.js';

/** A saved value: the existing record (`id`) or what was written (`id` null). */
export interface ValorGuardado {
  id: number | null;
  nombre: string;
}

export type TarjetaGuardada = TarjetaSolicitada & {
  id: number;
  /** Its servicio was already created: it cannot be changed nor removed. */
  creada: boolean;
};

export interface EdicionSolicitud {
  id: number;
  folio: string;
  version: number;
  proyectoBloqueado: boolean;
  numOficio: string;
  fechaOficio: string | null;
  dependencia: ValorGuardado;
  area: ValorGuardado | null;
  responsable: string;
  proyecto: ValorGuardado;
  comentarios: string | null;
  tarjetas: TarjetaGuardada[];
  /** The active values, plus the deactivated ones that the solicitud already uses. */
  catalogos: CatalogosSolicitud;
}

export interface CambiosSolicitud {
  /** The one that was read: saving over another one is refused. */
  version: number;
  datosGenerales: DatosGeneralesSolicitud;
  /** All that stay: without `id`, a new one. The saved ones that are missing are withdrawn. */
  tarjetas: (TarjetaSolicitada & { id?: number })[];
}
