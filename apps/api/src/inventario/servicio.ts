// Input of the creation of a servicio (HT-17, D-80, D-95): the common row and the extension row that its
// type requires. The database refuses a servicio without its extension, one of another type and the
// relations that D-80 does not allow (db/02, section 7); here the shape is closed so that the application
// cannot even build the wrong combination.
import type { Prisma } from '../generated/prisma/client.js';
import type { tipo_servicio } from '../generated/prisma/enums.js';

/** The columns of `servicio` that the caller chooses; the type comes from the variant and the audit is the database's. */
export type DatosServicio = Pick<
  Prisma.servicioUncheckedCreateInput,
  | 'nombre'
  | 'proyecto_id'
  | 'criticidad_id'
  | 'servidor_virtual_id'
  | 'estado'
  | 'motivo_creacion'
  | 'fecha_vencimiento'
  | 'notas'
>;

export type DatosAplicacion = Omit<Prisma.aplicacionUncheckedCreateInput, 'servicio_id'>;
export type DatosApi = Omit<Prisma.apiUncheckedCreateInput, 'servicio_id'>;
// `respaldo_base_datos` (nested create) is left out: backups are their own record (HU-13).
export type DatosBaseDatos = Omit<
  Prisma.base_datosUncheckedCreateInput,
  'servicio_id' | 'respaldo_base_datos'
>;

/** A servicio and its extension, one variant per type. */
export type CrearServicioInput =
  | { tipo: 'aplicacion'; servicio: DatosServicio; extension: DatosAplicacion }
  | { tipo: 'api'; servicio: DatosServicio; extension: DatosApi }
  | { tipo: 'base_datos'; servicio: DatosServicio; extension: DatosBaseDatos };

export const TIPOS_SERVICIO: readonly tipo_servicio[] = ['aplicacion', 'api', 'base_datos'];

export function isTipoServicio(tipo: unknown): tipo is tipo_servicio {
  return typeof tipo === 'string' && (TIPOS_SERVICIO as readonly string[]).includes(tipo);
}

/** Who consumes or queries whom (D-80): an id of a servicio and the ids it points to. */
export function validateRelaciones(origenId: unknown, destinoIds: unknown): number[] {
  const isId = (n: unknown): n is number =>
    typeof n === 'number' && Number.isSafeInteger(n) && n > 0;
  if (!isId(origenId)) throw new Error('origenId must be a positive integer.');
  if (!Array.isArray(destinoIds) || !destinoIds.every(isId)) {
    throw new Error('destinoIds must be a list of positive integers.');
  }
  return [...new Set(destinoIds)]; // the same destination twice is one relation
}
