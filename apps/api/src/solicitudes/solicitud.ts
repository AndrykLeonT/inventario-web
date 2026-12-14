// Input of the edition of a solicitud (HT-19, D-87, D-96). The database sums 1 to `version` in every UPDATE and
// decides who may write each column (db/03); here the shape is closed so that the application cannot even
// ask for a column that is not a general datum of the solicitud (version, folio, notas, asignado_a_id...).
import type { Prisma } from '../generated/prisma/client.js';

/** The general columns of `solicitud` that an edition may change. Notas and the assignment have their own tasks. */
export type UpdateSolicitudData = Pick<
  Prisma.solicitudUncheckedUpdateInput,
  | 'num_oficio'
  | 'fecha_oficio'
  | 'proyecto_id'
  | 'proyecto_nuevo_nombre'
  | 'dependencia_id'
  | 'dependencia_texto'
  | 'area_id'
  | 'area_texto'
  | 'responsable'
  | 'comentarios_adicionales'
  | 'estado'
>;

/** What an edition returns: the new version, to be used in the next one. */
export interface SolicitudVersion {
  id: number;
  version: number;
}

export const EDITABLE_COLUMNS: readonly string[] = [
  'num_oficio',
  'fecha_oficio',
  'proyecto_id',
  'proyecto_nuevo_nombre',
  'dependencia_id',
  'dependencia_texto',
  'area_id',
  'area_texto',
  'responsable',
  'comentarios_adicionales',
  'estado',
] satisfies (keyof UpdateSolicitudData)[];

const isId = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0;

/**
 * Checks what the caller sends before anything reaches the database and returns the data to write.
 * An edition without any column would not run an UPDATE (Prisma skips it), so `version` would not go up and
 * the caller would believe it saved: it is rejected here.
 */
export function validateUpdate(
  id: unknown,
  expectedVersion: unknown,
  data: unknown,
): { id: number; expectedVersion: number; data: UpdateSolicitudData } {
  if (!isId(id)) throw new Error('id must be a positive integer.');
  if (!isId(expectedVersion)) throw new Error('expectedVersion must be a positive integer.');
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new Error('data must be an object with the columns to change.');
  }
  const entries = Object.entries(data).filter(([, value]) => value !== undefined);
  const unknownColumn = entries.find(([name]) => !EDITABLE_COLUMNS.includes(name));
  if (unknownColumn) throw new Error(`Column "${unknownColumn[0]}" cannot be edited this way.`);
  if (entries.length === 0) throw new Error('data must change at least one column.');
  return { id, expectedVersion, data: Object.fromEntries(entries) as UpdateSolicitudData };
}
