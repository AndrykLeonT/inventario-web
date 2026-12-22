// The changes of state of who attends (HU-29) and the Notas (HU-31), D-144.
import type { SolicitudEstado } from './solicitud-acceso.js';

/** With finishing (HU-30.2) and reopening (HU-42), D-147. Cancelling (HU-32) is apart. */
export const ACCIONES_DE_ESTADO = {
  iniciar: { desde: 'asignado', hacia: 'en_curso' },
  pendiente: { desde: 'en_curso', hacia: 'pendiente' },
  retomar: { desde: 'pendiente', hacia: 'en_curso' },
  finalizar: { desde: 'en_curso', hacia: 'finalizado' },
  reabrir: { desde: 'finalizado', hacia: 'pendiente' },
} as const satisfies Record<string, { desde: SolicitudEstado; hacia: SolicitudEstado }>;

export type AccionDeEstado = keyof typeof ACCIONES_DE_ESTADO;

/** The next step that is offered in a state; finishing and reopening have their own buttons. */
export const accionDeEstado = (estado: SolicitudEstado): AccionDeEstado | null =>
  (['iniciar', 'pendiente', 'retomar'] as const).find(
    (accion) => ACCIONES_DE_ESTADO[accion].desde === estado,
  ) ?? null;

export interface CambioDeEstado {
  /** The one that was read: changing over another one is refused. */
  version: number;
  accion: AccionDeEstado;
  /** Required to leave it pendiente and to reopen it. */
  motivo?: string;
  /** Only to reopen one whose encargado is inactive: who attends it now (administrador). */
  encargadoId?: number;
}

export interface CambioDeNotas {
  version: number;
  /** Empty removes them. */
  notas: string;
}

/** What the history says when the department changed the Notas. Their text is not copied there. */
export const DETALLE_NOTAS = 'Notas';
