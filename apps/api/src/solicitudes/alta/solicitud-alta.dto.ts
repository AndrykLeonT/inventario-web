import {
  MENSAJE_SIN_TARJETAS,
  TIPOS_TARJETA,
  validarDatosGenerales,
  validarTarjeta,
  type CampoTextoTarjeta,
  type DatosGeneralesSolicitud,
  type NuevaSolicitud,
  type TarjetaSolicitada,
  type TipoTarjeta,
  type ValorSolicitado,
} from '@inventario/shared';
import { FieldsException } from '../../errors/fields.exception.js';

const INVALID = 'Hay datos que no son válidos.';
const MAX_ID = 2_147_483_647;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The catalog fields and the free texts that each type of tarjeta has; nothing else is read. */
const CAMPOS: Record<TipoTarjeta, { ids: string[]; textos: CampoTextoTarjeta[] }> = {
  aplicacion: {
    ids: ['tipoComponenteId', 'arquitecturaId', 'despliegueId', 'criticidadId'],
    textos: ['notas', 'lenguajeFramework', 'versionLenguaje'],
  },
  api: {
    ids: ['estiloId'],
    textos: ['notas', 'versionApi', 'lenguajeFramework', 'versionLenguaje'],
  },
  base_datos: { ids: [], textos: ['notas', 'motor', 'version', 'usuarioBd', 'puerto'] },
};

export type Errores = Record<string, string>;
type Objeto = Record<string, unknown>;

const objeto = (value: unknown): Objeto =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Objeto) : {};

/** A text without the spaces around; empty or absent, undefined. Anything else that is not a text is an error. */
function texto(value: unknown, campo: string, errores: Errores): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') {
    errores[campo] = 'Escribe un texto.';
    return undefined;
  }
  return value.trim() === '' ? undefined : value.trim();
}

const esId = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= MAX_ID;

/** `{ id }` or `{ texto }`; what is neither is an empty text, which the rules of the field refuse. */
function valor(value: unknown): ValorSolicitado {
  const { id, texto: escrito } = objeto(value);
  if (esId(id)) return { id };
  return { texto: typeof escrito === 'string' ? escrito.trim() : '' };
}

export function datosGenerales(body: unknown, errores: Errores): DatosGeneralesSolicitud {
  const dato = objeto(body);
  const fechaOficio = texto(dato['fechaOficio'], 'fechaOficio', errores);
  const comentarios = texto(dato['comentarios'], 'comentarios', errores);
  return {
    numOficio: texto(dato['numOficio'], 'numOficio', errores) ?? '',
    ...(fechaOficio !== undefined && { fechaOficio }),
    dependencia: valor(dato['dependencia']),
    ...(dato['area'] !== undefined && dato['area'] !== null && { area: valor(dato['area']) }),
    responsable: texto(dato['responsable'], 'responsable', errores) ?? '',
    proyecto: valor(dato['proyecto']),
    ...(comentarios !== undefined && { comentarios }),
  };
}

export function tarjeta(
  body: unknown,
  prefijo: string,
  errores: Errores,
  /** A saved one: whether its date changed is only known when it is compared with the saved one. */
  guardada = false,
): TarjetaSolicitada | undefined {
  const dato = objeto(body);
  const tipo = TIPOS_TARJETA.find((t) => t === dato['tipo']);
  if (tipo === undefined) {
    errores[`${prefijo}.tipo`] = 'Elige aplicación, API o base de datos.';
    return undefined;
  }
  const propios: Errores = {};
  const leida: Objeto = {
    tipo,
    nombre: texto(dato['nombre'], 'nombre', propios) ?? '',
  };
  const fecha = texto(dato['fechaVencimiento'], 'fechaVencimiento', propios);
  if (fecha !== undefined) leida['fechaVencimiento'] = fecha;
  for (const campo of CAMPOS[tipo].textos) {
    const escrito = texto(dato[campo], campo, propios);
    if (escrito !== undefined) leida[campo] = escrito;
  }
  for (const campo of CAMPOS[tipo].ids) {
    const id = dato[campo];
    if (id === undefined || id === null) continue;
    if (esId(id)) leida[campo] = id;
    else propios[campo] = 'Elige un valor de la lista.';
  }
  if (tipo === 'base_datos' && dato['restoACargoDelDba'] === true) {
    leida['restoACargoDelDba'] = true;
  }
  const resultado = leida as unknown as TarjetaSolicitada;
  for (const [campo, mensaje] of Object.entries({
    ...validarTarjeta(resultado, new Date(), guardada ? resultado.fechaVencimiento : undefined),
    ...propios,
  })) {
    errores[`${prefijo}.${campo}`] = mensaje;
  }
  return resultado;
}

/**
 * The body of POST /solicitudes (HU-21.1): `{ claveEnvio, datosGenerales, tarjetas }`. The errors of the general data go under
 * their name and the ones of a tarjeta under `tarjetas.<position>.<field>`. The limit of the size of the body (HT-24)
 * is also the limit of how many tarjetas can come.
 */
export function parseNuevaSolicitud(body: unknown): NuevaSolicitud {
  const dato = objeto(body);
  const errores: Errores = {};
  const clave = dato['claveEnvio'];
  const claveEnvio = typeof clave === 'string' && UUID.test(clave) ? clave.toLowerCase() : '';
  if (claveEnvio === '')
    errores['claveEnvio'] = 'Vuelve a cargar la página para enviar la solicitud.';
  const generales = datosGenerales(dato['datosGenerales'], errores);
  Object.assign(errores, { ...validarDatosGenerales(generales), ...errores });

  const lista = Array.isArray(dato['tarjetas']) ? (dato['tarjetas'] as unknown[]) : [];
  if (lista.length === 0) errores['tarjetas'] = MENSAJE_SIN_TARJETAS;
  const tarjetas = lista.map((item, i) => tarjeta(item, `tarjetas.${i}`, errores));

  if (Object.keys(errores).length > 0) {
    throw new FieldsException(400, 'invalid_request', INVALID, errores);
  }
  return { claveEnvio, datosGenerales: generales, tarjetas: tarjetas as TarjetaSolicitada[] };
}
