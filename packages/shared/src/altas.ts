// The alta (creation) of a record of the inventory (HU-07, D-121): what the forms send and the rules that the web and the
// API apply the same way. The API repeats them to give clear messages and the database is still the barrier (D-96): the
// formats are the `CHECK` of db/01_esquema.sql (`es_ipv4`, `es_cidr_ipv4`) and the names are unique among the
// records that are not eliminated.

/** The kinds that already have an alta. HU-10 adds servidor virtual. */
export const ENTIDADES_ALTA = ['red', 'vlan', 'ip', 'host_fisico'] as const;
export type EntidadAlta = (typeof ENTIDADES_ALTA)[number];

export const esEntidadAlta = (value: string): value is EntidadAlta =>
  (ENTIDADES_ALTA as readonly string[]).includes(value);

export const NOMBRE_REGISTRO_MAX = 150;
export const DESCRIPCION_MAX = 255;
/** The name of a host is a name or a domain: `varchar(255)`. */
export const NOMBRE_HOST_MAX = 255;
export const UBICACION_MAX = 150;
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

/**
 * A value of a catalog (the forti of a red or VLAN, the type of assignment of an IP): one that exists (`id`), or a name
 * that is added to the catalog in the same save (HU-06).
 */
export type ValorCatalogoAlta = { id: number } | { nombre: string };

export interface AltaRedInput {
  nombre: string;
  forti: ValorCatalogoAlta;
  descripcion?: string;
  segmentoCidr?: string;
  activo: boolean;
  notas?: string;
}

export interface AltaVlanInput extends AltaRedInput {
  redId: number;
  puertaEnlace?: string;
}

export interface AltaIpInput {
  direccion: string;
  vlanId: number;
  nombre?: string;
  tipoAsignacion: ValorCatalogoAlta;
  activo: boolean;
  notas?: string;
}

export interface AltaHostInput {
  /** Name or domain. */
  nombre: string;
  descripcion?: string;
  /** The IP that the host has: one that is free and of the type host físico. Without it the host is saved with no IP. */
  ipId?: number;
  ubicacion?: string;
  activo: boolean;
  notas?: string;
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

/** The name of a catalog value that is typed to add it (a type of assignment): required, as long as a catalog name. */
export function validarNombreTipoAsignacion(texto: string): string | null {
  if (texto === '') return 'Elige o escribe un tipo de asignación.';
  if (texto.length > NOMBRE_REGISTRO_MAX) {
    return `El tipo de asignación no puede pasar de ${NOMBRE_REGISTRO_MAX} caracteres.`;
  }
  return null;
}

/** The address of an IP: required, IPv4. */
export function validarDireccionIp(texto: string): string | null {
  if (texto === '') return 'Escribe la dirección IP.';
  return esIpv4(texto) ? null : 'Escribe una dirección válida, por ejemplo 192.0.2.1.';
}

/** What an IP belongs to (a person, a printer): optional, as long as the column. */
export function validarNombreIp(texto: string): string | null {
  return texto.length > NOMBRE_REGISTRO_MAX
    ? `El nombre no puede pasar de ${NOMBRE_REGISTRO_MAX} caracteres.`
    : null;
}

/** The name or domain of a host: required, as long as the column. */
export function validarNombreHost(texto: string): string | null {
  if (texto === '') return 'Escribe el nombre o el dominio.';
  return texto.length > NOMBRE_HOST_MAX
    ? `El nombre no puede pasar de ${NOMBRE_HOST_MAX} caracteres.`
    : null;
}

/** Where the equipment is (room, rack, site): optional, as long as the column. */
export function validarUbicacion(texto: string): string | null {
  return texto.length > UBICACION_MAX
    ? `La ubicación no puede pasar de ${UBICACION_MAX} caracteres.`
    : null;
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

/** The four numbers of an IPv4 address as one number, or null if it is not an address. */
function ipANumero(direccion: string): number | null {
  if (!esIpv4(direccion)) return null;
  return direccion.split('.').reduce((total, parte) => total * 256 + Number(parte), 0);
}

/**
 * Whether `direccion` is inside the segment `cidr` (`192.0.2.0/24`). It is false for anything that is not an address or a
 * segment; the callers only ask once both are valid. A /0 holds every address.
 */
export function ipEnSegmento(direccion: string, cidr: string): boolean {
  if (!esCidrIpv4(cidr)) return false;
  const [base, bits] = cidr.split('/') as [string, string];
  const ip = ipANumero(direccion);
  const red = ipANumero(base);
  if (ip === null || red === null) return false;
  const tamano = 2 ** (32 - Number(bits));
  return Math.floor(ip / tamano) === Math.floor(red / tamano);
}
