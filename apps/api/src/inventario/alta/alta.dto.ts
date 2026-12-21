import { NotFoundException } from '@nestjs/common';
import {
  esEntidadAlta,
  validarDescripcion,
  validarNombreForti,
  validarNombreRegistro,
  validarNotas,
  validarPuertaEnlace,
  validarSegmentoCidr,
  type AltaRedInput,
  type AltaVlanInput,
  type EntidadAlta,
  type FortiAlta,
} from '@inventario/shared';
import { FieldsException } from '../../errors/fields.exception.js';

const INVALID = 'Hay datos que no son válidos.';
const MAX_ID = 2_147_483_647;
const NOT_FOUND = 'No se encontró ese formulario.';

/** An entity that has no alta yet is a 404, like a route that does not exist. */
export function parseAltaEntidad(value: string): EntidadAlta {
  if (!esEntidadAlta(value)) throw new NotFoundException(NOT_FOUND);
  return value;
}

export type AltaInput =
  { entidad: 'red'; datos: AltaRedInput } | { entidad: 'vlan'; datos: AltaVlanInput };

type Campos = Record<string, string>;

const record = (body: unknown): Record<string, unknown> =>
  typeof body === 'object' && body !== null && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {};

/** A text of the form: only strings; an empty or missing optional text is `undefined`. A huge text is not worked on. */
function opcional(
  valor: unknown,
  techo: number,
  campos: Campos,
  campo: string,
): string | undefined {
  if (valor === undefined || valor === null || valor === '') return undefined;
  if (typeof valor !== 'string') {
    campos[campo] = 'Escribe un texto.';
    return undefined;
  }
  if (valor.length > techo * 4) {
    campos[campo] = 'El texto es demasiado largo.';
    return undefined;
  }
  const texto = valor.trim();
  return texto === '' ? undefined : texto;
}

const idValido = (valor: unknown): valor is number =>
  typeof valor === 'number' && Number.isInteger(valor) && valor >= 1 && valor <= MAX_ID;

function forti(valor: unknown, campos: Campos): FortiAlta | undefined {
  const dato = record(valor);
  if (dato['id'] !== undefined) {
    if (idValido(dato['id'])) return { id: dato['id'] };
    campos['forti'] = 'Elige un forti de la lista.';
    return undefined;
  }
  if (typeof dato['nombre'] === 'string' && dato['nombre'].length <= 600) {
    const nombre = dato['nombre'].trim();
    const problema = validarNombreForti(nombre);
    if (problema) campos['forti'] = problema;
    else return { nombre };
    return undefined;
  }
  campos['forti'] = 'Elige o escribe un forti.';
  return undefined;
}

/**
 * The body of POST /inventario/:entidad. What is not valid is a 400 that names each field (the web writes the message
 * under it); the optional texts that come empty are left out.
 */
export function parseAltaDto(entidad: EntidadAlta, body: unknown): AltaInput {
  const dato = record(body);
  const campos: Campos = {};

  let nombre = '';
  if (typeof dato['nombre'] !== 'string' || dato['nombre'].length > 600) {
    campos['nombre'] = 'Escribe el nombre.';
  } else {
    nombre = dato['nombre'].trim();
    const problema = validarNombreRegistro(nombre);
    if (problema) campos['nombre'] = problema;
  }

  const fortiElegido = forti(dato['forti'], campos);
  const descripcion = opcional(dato['descripcion'], 255, campos, 'descripcion');
  const segmentoCidr = opcional(dato['segmentoCidr'], 18, campos, 'segmentoCidr');
  const notas = opcional(dato['notas'], 4000, campos, 'notas');
  if (typeof dato['activo'] !== 'boolean') campos['activo'] = 'Indica si está activa.';

  for (const [campo, texto, validar] of [
    ['descripcion', descripcion, validarDescripcion],
    ['segmentoCidr', segmentoCidr, validarSegmentoCidr],
    ['notas', notas, validarNotas],
  ] as const) {
    if (campos[campo] === undefined && texto !== undefined) {
      const problema = validar(texto);
      if (problema) campos[campo] = problema;
    }
  }

  let redId = 0;
  let puertaEnlace: string | undefined;
  if (entidad === 'vlan') {
    if (idValido(dato['redId'])) redId = dato['redId'];
    else campos['redId'] = 'Elige una red de la lista.';
    puertaEnlace = opcional(dato['puertaEnlace'], 15, campos, 'puertaEnlace');
    if (campos['puertaEnlace'] === undefined && puertaEnlace !== undefined) {
      const problema = validarPuertaEnlace(puertaEnlace);
      if (problema) campos['puertaEnlace'] = problema;
    }
  }

  if (Object.keys(campos).length > 0) {
    throw new FieldsException(400, 'invalid_request', INVALID, campos);
  }

  const comun: AltaRedInput = {
    nombre,
    forti: fortiElegido!,
    activo: dato['activo'] as boolean,
    ...(descripcion !== undefined && { descripcion }),
    ...(segmentoCidr !== undefined && { segmentoCidr }),
    ...(notas !== undefined && { notas }),
  };
  return entidad === 'red'
    ? { entidad, datos: comun }
    : {
        entidad,
        datos: { ...comun, redId, ...(puertaEnlace !== undefined && { puertaEnlace }) },
      };
}
