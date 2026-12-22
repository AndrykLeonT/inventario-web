// The alta (creation) of a record of the inventory (HU-07, D-121): what the forms send and the rules that the web and the
// API apply the same way. The API repeats them to give clear messages and the database is still the barrier (D-96): the
// formats are the `CHECK` of db/01_esquema.sql (`es_ipv4`, `es_cidr_ipv4`) and the names are unique among the
// records that are not eliminated.

/** The kinds that already have an alta. */
export const ENTIDADES_ALTA = [
  'red',
  'vlan',
  'ip',
  'host_fisico',
  'servidor_virtual',
  'proyecto',
  'aplicacion',
  'api',
  'base_datos',
] as const;
export type EntidadAlta = (typeof ENTIDADES_ALTA)[number];

export const esEntidadAlta = (value: string): value is EntidadAlta =>
  (ENTIDADES_ALTA as readonly string[]).includes(value);

export const NOMBRE_REGISTRO_MAX = 150;
export const DESCRIPCION_MAX = 255;
/** The name of a host is a name or a domain: `varchar(255)`. */
export const NOMBRE_HOST_MAX = 255;
export const UBICACION_MAX = 150;
/** The description of a proyecto is a long text; this is a ceiling, like the one of the notes. */
export const DESCRIPCION_PROYECTO_MAX = 4000;
/** What the columns of a virtual server hold: `integer`, `numeric(8,2)` and `numeric(10,2)`. */
export const ENTERO_MAX = 2_147_483_647;
export const MEMORIA_GB_MAX = 999_999.99;
export const ESPACIO_DISCO_GB_MAX = 99_999_999.99;
/** The values that the form brings written for Docker and Docker Compose (D-85); they are the ones of the seeds. */
export const VERSION_DOCKER_PREDETERMINADA = '20.10.18';
export const VERSION_COMPOSE_PREDETERMINADA = '2.11.0';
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
  /** `YYYY-MM-DD`; without it, indefinido (HU-46). */
  fechaVencimiento?: string;
  redId: number;
  puertaEnlace?: string;
}

export interface AltaIpInput {
  /** `YYYY-MM-DD`; without it, indefinido (HU-46). */
  fechaVencimiento?: string;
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

export interface AltaServidorInput {
  /** `YYYY-MM-DD`; without it, indefinido (HU-46). */
  fechaVencimiento?: string;
  nombre: string;
  cpu?: number;
  memoriaGb?: number;
  numDiscos?: number;
  espacioDiscoGb?: number;
  sistemaOperativo?: ValorCatalogoAlta;
  versionDocker?: ValorCatalogoAlta;
  versionCompose?: ValorCatalogoAlta;
  hostFisicoId: number;
  /** The IP that the server has: one that is free and of the type servidor virtual. Without it it is saved with no IP. */
  ipId?: number;
  migrarNube: boolean;
  convertirContenedor: boolean;
  activo: boolean;
  notas?: string;
}

export interface AltaProyectoInput {
  /** `YYYY-MM-DD`; without it, indefinido (HU-46). */
  fechaVencimiento?: string;
  nombre: string;
  descripcion?: string;
  /** One that exists or a name that is added to the catalog in the same save. */
  dependencia: ValorCatalogoAlta;
  /** Optional. One that is not of the dependencia is refused; a name that is new is added under it. */
  area?: ValorCatalogoAlta;
  activo: boolean;
  notas?: string;
}

// The texts of the extension of an aplicacion or an API (db/01): the longest each one can be.
export const LENGUAJE_FRAMEWORK_MAX = 100;
export const VERSION_TEXTO_MAX = 30;
export const REPOSITORIO_MAX = 200;
export const PROPIETARIO_MAX = 150;
export const HOST_FQDN_MAX = 255;

/** The most servicios that one servicio consumes, and the most that it queries (HU-14). */
export const RELACIONES_MAX = 50;

/** What an aplicacion and an API ask in common (HU-12, D-126). A catalog value is one chosen or a name to add. */
export interface AltaServicioInput {
  /** `YYYY-MM-DD`; without it, indefinido (HU-46). */
  fechaVencimiento?: string;
  nombre: string;
  proyectoId: number;
  criticidad?: ValorCatalogoAlta;
  despliegue?: ValorCatalogoAlta;
  lenguajeFramework?: string;
  versionLenguaje?: string;
  repositorio?: string;
  propietario?: string;
  /** The virtual server where it is: optional, one only (Serverless and PaaS have none, D-29). */
  servidorVirtualId?: number;
  /** The aplicaciones and APIs that it consumes (HU-14, D-80): ids. */
  consume?: number[];
  /** The bases de datos that it queries: ids. */
  consulta?: number[];
  activo: boolean;
  notas?: string;
}

export interface AltaAplicacionInput extends AltaServicioInput {
  tipoComponente?: ValorCatalogoAlta;
  arquitectura?: ValorCatalogoAlta;
  /** «¿Es propia?»: Sí, No or not said. */
  esPropia?: boolean;
  hostFqdn?: string;
}

export interface AltaApiInput extends AltaServicioInput {
  estilo?: ValorCatalogoAlta;
  versionApi?: string;
}

// The texts of the extension of a base de datos and of each respaldo (db/01): the longest each one can be.
export const MOTOR_MAX = 50;
export const RUTA_SERVIDOR_MAX = 255;
export const PUERTO_MAX = 20;
export const USUARIO_BD_MAX = 100;
export const RESPALDO_NOMBRE_MAX = 150;
export const RESPALDO_UBICACION_MAX = 255;
export const RESPALDO_RUTA_MAX = 255;
export const RESPALDO_FRECUENCIA_MAX = 50;
/** The most respaldos that one alta carries; there is no limit in the database, this one only keeps the form usable. */
export const RESPALDOS_MAX = 10;

/** A respaldo of a base de datos (HU-13, D-127): all of its fields are optional, but a row without any is not saved. */
export interface AltaRespaldoInput {
  /** Only when editing: the respaldo that the row is (a row without it is a new one; one that is not sent is removed). */
  id?: number;
  nombre?: string;
  ubicacion?: string;
  ruta?: string;
  frecuencia?: string;
  notas?: string;
}

/** The alta of a base de datos (HU-13, D-127): a servicio with its extension and its respaldos. */
export interface AltaBaseDatosInput {
  /** `YYYY-MM-DD`; without it, indefinido (HU-46). */
  fechaVencimiento?: string;
  nombre: string;
  proyectoId: number;
  criticidad?: ValorCatalogoAlta;
  /** The virtual server where it is: optional, one only. */
  servidorVirtualId?: number;
  motor?: string;
  version?: string;
  puerto?: string;
  /** «¿En contenedor?»: Sí, No or not said. */
  enContenedor?: boolean;
  rutaServidor?: string;
  /** Only the name of the user: a password is never saved (RNF-SEG-06). */
  usuarioBd?: string;
  /** The state of the respaldo (Sí, No, Próximo a respaldar): chosen or a name to add. */
  estadoRespaldo?: ValorCatalogoAlta;
  respaldos: AltaRespaldoInput[];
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

const esEntero = (n: number): boolean => Number.isFinite(n) && Number.isInteger(n);
/** At most two decimals, like `numeric(_, 2)`. */
const tieneHastaDosDecimales = (n: number): boolean =>
  Number.isFinite(n) && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;

/** Cores of a virtual server: a whole number above 0 (`CHECK (cpu > 0)`). Optional: the caller does not ask for an empty one. */
export function validarCpu(n: number): string | null {
  if (!esEntero(n)) return 'La CPU debe ser un número entero.';
  if (n < 1) return 'La CPU debe ser mayor que 0.';
  return n > ENTERO_MAX ? 'La CPU es demasiado grande.' : null;
}

/** Memory in GB: above 0, with up to two decimals (`numeric(8,2)`). */
export function validarMemoriaGb(n: number): string | null {
  if (!Number.isFinite(n)) return 'La memoria debe ser un número, por ejemplo 16 o 16.5.';
  if (n <= 0) return 'La memoria debe ser mayor que 0.';
  if (!tieneHastaDosDecimales(n)) return 'La memoria admite hasta dos decimales.';
  return n > MEMORIA_GB_MAX ? 'La memoria es demasiado grande.' : null;
}

/** Number of disks: a whole number, 0 or more (`CHECK (num_discos >= 0)`). */
export function validarNumDiscos(n: number): string | null {
  if (!esEntero(n)) return 'El número de discos debe ser un número entero.';
  if (n < 0) return 'El número de discos no puede ser negativo.';
  return n > ENTERO_MAX ? 'El número de discos es demasiado grande.' : null;
}

/** Total disk space in GB: above 0, with up to two decimals (`numeric(10,2)`). */
export function validarEspacioDiscoGb(n: number): string | null {
  if (!Number.isFinite(n)) return 'El espacio debe ser un número, por ejemplo 500 o 500.5.';
  if (n <= 0) return 'El espacio debe ser mayor que 0.';
  if (!tieneHastaDosDecimales(n)) return 'El espacio admite hasta dos decimales.';
  return n > ESPACIO_DISCO_GB_MAX ? 'El espacio es demasiado grande.' : null;
}

/** The name of a catalog value that is typed to add it where the field is optional: not empty, as long as a catalog name. */
export function validarValorCatalogo(texto: string, etiqueta: string): string | null {
  if (texto === '') return `Escribe ${etiqueta} o déjalo en blanco.`;
  return texto.length > NOMBRE_REGISTRO_MAX
    ? `El valor no puede pasar de ${NOMBRE_REGISTRO_MAX} caracteres.`
    : null;
}

/** The text of a number field as a number: only digits and, if it has, a point. Anything else is `NaN`. */
export function leerNumero(texto: string): number {
  return /^\d+(\.\d+)?$/.test(texto) ? Number(texto) : Number.NaN;
}

/** The description of a proyecto: optional, a long text. */
/** An optional text with the length of its column: `etiqueta` is how the message names it («El repositorio»). */
export function validarTextoMax(texto: string, max: number, etiqueta: string): string | null {
  return texto.length > max ? `${etiqueta} no puede pasar de ${max} caracteres.` : null;
}

export function validarDescripcionProyecto(texto: string): string | null {
  return texto.length > DESCRIPCION_PROYECTO_MAX
    ? `La descripción no puede pasar de ${DESCRIPCION_PROYECTO_MAX} caracteres.`
    : null;
}

/** The name of a catalog value that is typed where the field is required (the dependencia of a proyecto). */
export function validarNombreObligatorio(texto: string, etiqueta: string): string | null {
  if (texto === '') return `Elige o escribe ${etiqueta}.`;
  return texto.length > NOMBRE_REGISTRO_MAX
    ? `El valor no puede pasar de ${NOMBRE_REGISTRO_MAX} caracteres.`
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
