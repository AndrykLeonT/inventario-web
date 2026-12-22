// The changes of state of who attends (HU-29) and the Notas (HU-31), D-144.
import type { SolicitudEstado } from './solicitud-acceso.js';

/** Finishing (HU-30.2), cancelling (HU-32) and reopening (HU-42) are apart. */
export const ACCIONES_DE_ESTADO = {
  iniciar: { desde: 'asignado', hacia: 'en_curso' },
  pendiente: { desde: 'en_curso', hacia: 'pendiente' },
  retomar: { desde: 'pendiente', hacia: 'en_curso' },
} as const satisfies Record<string, { desde: SolicitudEstado; hacia: SolicitudEstado }>;

export type AccionDeEstado = keyof typeof ACCIONES_DE_ESTADO;

/** What is offered in a state; nothing in the ones that have no action of these. */
export const accionDeEstado = (estado: SolicitudEstado): AccionDeEstado | null =>
  (Object.keys(ACCIONES_DE_ESTADO) as AccionDeEstado[]).find(
    (accion) => ACCIONES_DE_ESTADO[accion].desde === estado,
  ) ?? null;

export interface CambioDeEstado {
  /** The one that was read: changing over another one is refused. */
  version: number;
  accion: AccionDeEstado;
  /** Required to leave it pendiente. */
  motivo?: string;
}

export interface CambioDeNotas {
  version: number;
  /** Empty removes them. */
  notas: string;
}

/** What the history says when the department changed the Notas. Their text is not copied there. */
export const DETALLE_NOTAS = 'Notas';
