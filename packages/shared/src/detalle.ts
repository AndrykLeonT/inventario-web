// The detail of a record of the inventory (HU-17, D-118): what `GET /api/inventario/:entidad/:id` answers and the
// screen draws. The API says what the record has and what it is related to; the labels and the order of the fields
// belong to the screen.
import type { EntidadListado } from './listados.js';

/** What a field of `datos` can hold: text, a number, a yes/no, or nothing (a field that was left empty). */
export type ValorDato = string | number | boolean | null;

/** A record that this one points to, or that points to this one: enough to write its link. */
export interface RelacionRegistro {
  entidad: EntidadListado;
  id: number;
  /** What the link says: the name, or the address in the case of an IP. */
  nombre: string;
  /** A record that is eliminated is still there to be read; the screen says so (D-57). */
  eliminado: boolean;
}

/** The records of one relation. `registros` is cut at `TOPE_RELACION`; `total` is how many there are. */
export interface GrupoRelacion {
  total: number;
  registros: RelacionRegistro[];
}

/** The most records that a relation lists; the rest are in the listing of that entity, already filtered. */
export const TOPE_RELACION = 200;

/** A respaldo of a base de datos, as the detail lists it (HU-13, D-127): it has no screen of its own, so it is not a link. */
export interface RespaldoDetalle {
  id: number;
  nombre: string | null;
  ubicacion: string | null;
  ruta: string | null;
  frecuencia: string | null;
  notas: string | null;
}

export interface DetalleRespuesta {
  entidad: EntidadListado;
  id: number;
  /** The name of the record, or its address in the case of an IP. */
  titulo: string;
  estado: 'activo' | 'inactivo';
  eliminado: boolean;
  /** The columns of the record with `snake_case` keys; the ones that point to another record come as its name. */
  datos: Record<string, ValorDato>;
  /** The expected fields that are empty (`cpu`, `ip`…): the record has «campos pendientes» if there is any (HU-18). */
  pendientes: string[];
  /** Relation key (`vlan`, `ips`, `servidores_virtuales`…) → its records. A relation with nothing has `total: 0`. */
  relaciones: Record<string, GrupoRelacion>;
  /** The solicitud a proyecto or a servicio was created for (HU-52); null if there is none. */
  solicitudOrigen?: { id: number; folio: string } | null;
  /** Only a base de datos has them: its respaldos that are not eliminated. */
  respaldos?: RespaldoDetalle[];
  notas: string | null;
  /** ISO instants; the screen shows them in America/Mazatlan. */
  creadoEn: string;
  creadoPor: string | null;
  actualizadoEn: string;
  actualizadoPor: string | null;
  eliminadoEn: string | null;
  eliminadoPor: string | null;
}
