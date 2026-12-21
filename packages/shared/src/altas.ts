// The alta (creation) of a record of the inventory (HU-07, D-121): what the forms send and the rules that the web and the
// API apply the same way. The API repeats them to give clear messages and the database is still the barrier (D-96): the
// formats are the `CHECK` of db/01_esquema.sql (`es_ipv4`, `es_cidr_ipv4`) and the names are unique among the
// records that are not eliminated.

/** The kinds that already have an alta. HU-08 to HU-10 add IP, host físico and servidor virtual. */
export const ENTIDADES_ALTA = ['red', 'vlan'] as const;
export type EntidadAlta = (typeof ENTIDADES_ALTA)[number];

export const esEntidadAlta = (value: string): value is EntidadAlta =>
  (ENTIDADES_ALTA as readonly string[]).includes(value);

export const NOMBRE_REGISTRO_MAX = 150;
export const DESCRIPCION_MAX = 255;
export const CIDR_MAX = 18;
export const IPV4_MAX = 15;
/** A ceiling for the notes, so that a huge text is not stored; the body of a request is cut at 64 kb anyway. */
export const NOTAS_MAX = 4000;

const OCTETO = '(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])';
const IPV4 = new RegExp(`^(${OCTETO}\\.){3}${OCTETO}$`);
const CIDR_IPV4 = new RegExp(`^(${OCTETO}\\.){3}${OCTETO}/(3[0-2]|[12]?[0-9])$`);

/** `192.0.2.1`: the same rule as `es_ipv4()` in the database. */
export const esIpv4 = (texto: string): boolean => IPV4.test(texto);
/** `192.0.2.0/24`: the same rule as `es_cidr_ipv4()` in the database. */
export const esCidrIpv4 = (texto: string): boolean => CIDR_IPV4.test(texto);

/** The forti of a red or VLAN: one that exists (`id`), or a name that is added to the catalog in the same save. */
export type FortiAlta = { id: number } | { nombre: string };

export interface AltaRedInput {
  nombre: string;
  forti: FortiAlta;
  descripcion?: string;
  segmentoCidr?: string;
  activo: boolean;
  notas?: string;
}

export interface AltaVlanInput extends AltaRedInput {
  redId: number;
  puertaEnlace?: string;
}

/** What the API answers to an alta: the id of the new record, to open its detail. */
export interface AltaRespuesta {
  id: number;
}

// ---- The messages of each field: null if it is valid. `texto` is already trimmed. ----

/** The name of a red or a VLAN (it is what identifies them, D-81): required. */
export function validarNombreRegistro(texto: string): string | null {
  if (texto === '') return 'Escribe el nombre.';
  if (texto.length > NOMBRE_REGISTRO_MAX) {
    return `El nombre no puede pasar de ${NOMBRE_REGISTRO_MAX} caracteres.`;
  }
  return null;
}

/** The name of a forti that is typed to add it: required, as long as the name of a catalog value. */
export function validarNombreForti(texto: string): string | null {
  if (texto === '') return 'Elige o escribe un forti.';
  if (texto.length > NOMBRE_REGISTRO_MAX) {
    return `El forti no puede pasar de ${NOMBRE_REGISTRO_MAX} caracteres.`;
  }
  return null;
}

export function validarDescripcion(texto: string): string | null {
  return texto.length > DESCRIPCION_MAX
    ? `La descripción no puede pasar de ${DESCRIPCION_MAX} caracteres.`
    : null;
}

/** Optional: empty is valid. */
export function validarSegmentoCidr(texto: string): string | null {
  if (texto === '') return null;
  return esCidrIpv4(texto) ? null : 'Escribe un segmento válido, por ejemplo 192.0.2.0/24.';
}

/** Optional: empty is valid. */
export function validarPuertaEnlace(texto: string): string | null {
  if (texto === '') return null;
  return esIpv4(texto) ? null : 'Escribe una dirección válida, por ejemplo 192.0.2.1.';
}

export function validarNotas(texto: string): string | null {
  return texto.length > NOTAS_MAX ? `Las notas no pueden pasar de ${NOTAS_MAX} caracteres.` : null;
}
