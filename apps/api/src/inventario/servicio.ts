// Input of the creation of a servicio (HT-17, D-80, D-95): the common row and the extension row that its
// type requires. The database refuses a servicio without its extension, one of another type and the
// relations that D-80 does not allow (db/02, section 7); here the shape is closed so that the application
// cannot even build the wrong combination.
import type { Prisma } from '../generated/prisma/client.js';
import type { tipo_servicio } from '../generated/prisma/enums.js';
import type { Tx } from '../prisma/transaction.service.js';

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

/**
 * Creates the servicio and its extension inside a transaction that the caller already has: `ServicioService.crear()`
 * opens its own; the alta of the inventory (HU-12) adds the catalog values that were typed in that same transaction, so
 * the history shows one save. Errors are not translated here: whoever owns the transaction does it.
 */
export async function crearServicioEn(
  tx: Tx,
  input: CrearServicioInput,
): Promise<{ id: number; tipo: CrearServicioInput['tipo'] }> {
  const servicio = await tx.servicio.create({
    data: { ...input.servicio, tipo: input.tipo },
    select: { id: true },
  });
  const servicio_id = servicio.id;
  switch (input.tipo) {
    case 'aplicacion':
      await tx.aplicacion.create({
        data: { ...input.extension, servicio_id },
        select: { servicio_id: true },
      });
      break;
    case 'api':
      await tx.api.create({
        data: { ...input.extension, servicio_id },
        select: { servicio_id: true },
      });
      break;
    case 'base_datos':
      await tx.base_datos.create({
        data: { ...input.extension, servicio_id },
        select: { servicio_id: true },
      });
      break;
  }
  return { id: servicio_id, tipo: input.tipo };
}

/**
 * Edits the servicio and its extension inside the transaction that the caller already has (HU-49): the same two rows as
 * `crearServicioEn`, each one updated. The type, the proyecto and the state are not written: a servicio does not change
 * type or proyecto, and the state changes with Activar o Inactivar. `tipo` has to be the one of the servicio: the
 * extension of another type does not exist, and the update fails.
 */
export async function actualizarServicioEn(
  tx: Tx,
  id: number,
  input: {
    servicio: Pick<
      DatosServicio,
      'nombre' | 'criticidad_id' | 'servidor_virtual_id' | 'notas' | 'fecha_vencimiento'
    >;
    extension:
      | { tipo: 'aplicacion'; datos: DatosAplicacion }
      | { tipo: 'api'; datos: DatosApi }
      | { tipo: 'base_datos'; datos: DatosBaseDatos };
  },
): Promise<void> {
  await tx.servicio.update({ where: { id }, data: input.servicio, select: { id: true } });
  const where = { servicio_id: id };
  const select = { servicio_id: true } as const;
  switch (input.extension.tipo) {
    case 'aplicacion':
      await tx.aplicacion.update({ where, data: input.extension.datos, select });
      break;
    case 'api':
      await tx.api.update({ where, data: input.extension.datos, select });
      break;
    case 'base_datos':
      await tx.base_datos.update({ where, data: input.extension.datos, select });
      break;
  }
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
