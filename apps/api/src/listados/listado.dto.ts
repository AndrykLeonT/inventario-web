import { NotFoundException } from '@nestjs/common';
import {
  DIRECCIONES,
  DISPONIBILIDADES,
  ESTADOS_REGISTRO,
  LISTADO_OPCIONES,
  LISTADOS_CON_DISPONIBILIDAD,
  MODOS_ELIMINADOS,
  TAMANO_TODOS,
  TAMANOS_PAGINA,
  esEntidadListado,
  type Direccion,
  type Disponibilidad,
  type EntidadListado,
  type EstadoRegistro,
  type ListadoConsulta,
  type ModoEliminadosListado,
  type TamanoPagina,
} from '@inventario/shared';
import { FieldsException } from '../errors/fields.exception.js';

const INVALID = 'Hay datos que no son válidos.';
const ID = /^[1-9]\d{0,9}$/;
const MAX_ID = 2_147_483_647;
const PAGE = /^[1-9]\d{0,5}$/;
const SEARCH_MAX = 200;
const COMMON = ['buscar', 'estado', 'eliminados', 'orden', 'dir', 'pagina', 'tamano'];
const PENDIENTES_ON = '1';

/** A listing that does not exist is a 404, like a record that does not exist. */
export function parseEntidad(value: string): EntidadListado {
  if (!esEntidadListado(value)) throw new NotFoundException('No se encontró ese listado.');
  return value;
}

const oneOf = <T extends string>(options: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (options as readonly string[]).includes(value);

/**
 * The query of GET /listados/:entidad. What is not valid is a 400 that names the parameter, not a list that quietly
 * ignores it and hides the mistake; a parameter that the entity does not have is not valid either.
 */
export function parseListadoConsulta(entidad: EntidadListado, query: unknown): ListadoConsulta {
  const params =
    typeof query === 'object' && query !== null ? (query as Record<string, unknown>) : {};
  const opciones = LISTADO_OPCIONES[entidad];
  const consulta: ListadoConsulta = {};
  const fields: Record<string, string> = {};
  const filtros: Record<string, number> = {};

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue;
    if (typeof value !== 'string') {
      fields[key] = 'Escribe un solo valor.';
      continue;
    }
    if (key === 'buscar') {
      if (value.length > SEARCH_MAX) fields[key] = 'La búsqueda es demasiado larga.';
      else if (value.trim() !== '') consulta.buscar = value.trim();
    } else if (key === 'estado') {
      if (oneOf(ESTADOS_REGISTRO, value)) consulta.estado = value as EstadoRegistro;
      else fields[key] = 'Elige activo o inactivo.';
    } else if (key === 'eliminados') {
      if (oneOf(MODOS_ELIMINADOS, value)) consulta.eliminados = value as ModoEliminadosListado;
      else fields[key] = 'Elige ocultar, incluir o solo.';
    } else if (key === 'orden') {
      if (oneOf(opciones.orden, value)) consulta.orden = value;
      else fields[key] = 'No se puede ordenar por esa columna.';
    } else if (key === 'dir') {
      if (oneOf(DIRECCIONES, value)) consulta.dir = value as Direccion;
      else fields[key] = 'Elige asc o desc.';
    } else if (key === 'pagina') {
      if (PAGE.test(value)) consulta.pagina = Number(value);
      else fields[key] = 'La página no es válida.';
    } else if (key === 'tamano') {
      if (value === TAMANO_TODOS) consulta.tamano = TAMANO_TODOS;
      else if (oneOf(TAMANOS_PAGINA.map(String), value)) {
        consulta.tamano = Number(value) as TamanoPagina;
      } else fields[key] = 'Elige 12, 25, 50, 100 o todos.';
    } else if (key === 'pendientes') {
      if (value === PENDIENTES_ON) consulta.pendientes = true;
      else fields[key] = 'Escribe 1 para ver solo los que tienen campos pendientes.';
    } else if (key === 'disponibilidad' && LISTADOS_CON_DISPONIBILIDAD.includes(entidad)) {
      if (oneOf(DISPONIBILIDADES, value)) consulta.disponibilidad = value as Disponibilidad;
      else fields[key] = 'Elige asignada o libre.';
    } else if ((opciones.filtros as readonly string[]).includes(key)) {
      if (ID.test(value) && Number(value) <= MAX_ID) filtros[key] = Number(value);
      else fields[key] = 'Elige un valor de la lista.';
    } else if (!COMMON.includes(key)) {
      fields[key] = 'Ese filtro no existe en este listado.';
    }
  }

  if (Object.keys(fields).length > 0)
    throw new FieldsException(400, 'invalid_request', INVALID, fields);
  if (Object.keys(filtros).length > 0) consulta.filtros = filtros;
  return consulta;
}
