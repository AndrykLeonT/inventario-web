// The history of changes of a record of the inventory (HU-19): what `GET /api/inventario/:entidad/:id/historial`
// answers and the tab «Historial de cambios» draws. The API groups the rows of `historial_cambios` by save
// (`cambio_id`, D-84) and says the values in words (the ids of the records that a field points to come as their name);
// the labels of the fields and of the actions belong to the screen.

/** The actions of `accion_historial` (db/01_esquema.sql). */
export const ACCIONES_HISTORIAL = [
  'crear',
  'editar',
  'activar',
  'inactivar',
  'eliminar',
  'restaurar',
  'importar',
] as const;
export type AccionHistorial = (typeof ACCIONES_HISTORIAL)[number];

/** How many saves one page of the history has; «Ver más» asks for the next page. */
export const TAMANO_HISTORIAL = 25;

/** One field that a save changed. A value that was empty is `null`. */
export interface CampoCambiado {
  campo: string;
  anterior: string | null;
  nuevo: string | null;
}

/** One save: who, when, what and, in a restoration, why. */
export interface CambioHistorial {
  /** Groups the fields of one save; the screen uses it as the key of the row. */
  cambioId: string;
  accion: AccionHistorial;
  /** ISO instant; the screen shows it in America/Mazatlan. */
  fecha: string;
  usuario: string | null;
  /** The reason: required to restore (D-87). */
  nota: string | null;
  /** Empty in a creation, which has no fields to list. */
  campos: CampoCambiado[];
}

export interface HistorialRespuesta {
  cambios: CambioHistorial[];
  pagina: number;
  /** How many saves the record has in all. */
  total: number;
  hayMas: boolean;
}
