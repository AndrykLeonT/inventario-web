// Editing a record of the inventory (HU-49, D-131): what the form is given to start with and what the screen sends back.
import type { EntidadAlta } from './altas.js';
import type { Sugerencia } from './sugerencias.js';

/**
 * The types that can be edited. They grow with each cut of HU-49: the infrastructure first, then proyecto, aplicación
 * and API, then base de datos.
 */
export const ENTIDADES_EDICION = [
  'red',
  'vlan',
  'ip',
  'host_fisico',
  'servidor_virtual',
  'proyecto',
  'aplicacion',
  'api',
  'base_datos',
] as const satisfies readonly EntidadAlta[];
export type EntidadEdicion = (typeof ENTIDADES_EDICION)[number];

export const esEntidadEdicion = (value: unknown): value is EntidadEdicion =>
  (ENTIDADES_EDICION as readonly unknown[]).includes(value);

/** What a field of the form starts with: a text, a number, a yes/no, nothing, a value chosen from a list, or several (the relations). */
/** A respaldo of a base de datos as the form of its edit starts with it. */
export interface RespaldoEdicion {
  id: number;
  nombre: string | null;
  ubicacion: string | null;
  ruta: string | null;
  frecuencia: string | null;
  notas: string | null;
}

export type ValorEdicion =
  string | number | boolean | null | Sugerencia | Sugerencia[] | RespaldoEdicion[];

/** The fields of the form with the names of the alta (`nombre`, `forti`, `ipId`…); the chosen ones come with their name. */
export type ValoresEdicion = Record<string, ValorEdicion | undefined>;

/** GET /api/inventario/:entidad/:id/edicion */
export interface EdicionRespuesta {
  entidad: EntidadEdicion;
  id: number;
  /**
   * When the record was last saved, in milliseconds (ISO). It goes back with the save: if the record changed in the
   * meantime, the save is refused (409 `version_desactualizada`) instead of overwriting what somebody else did.
   */
  actualizadoEn: string;
  valores: ValoresEdicion;
}
