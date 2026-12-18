import { NotFoundException } from '@nestjs/common';
import {
  CATALOGO_CON_DEPENDENCIA,
  CATALOGO_NOMBRE_MAX,
  ESTADOS_CATALOGO,
  esCatalogo,
  validarNombreCatalogo,
  type Catalogo,
  type EstadoCatalogo,
} from '@inventario/shared';
import { FieldsException } from '../errors/fields.exception.js';

const INVALID = 'Hay datos que no son válidos.';
const ID = /^[1-9]\d{0,9}$/;
const MAX_ID = 2_147_483_647;

function fail(fields: Record<string, string>): never {
  throw new FieldsException(400, 'invalid_request', INVALID, fields);
}

function record(body: unknown): Record<string, unknown> {
  return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
}

/** A list that does not exist is a 404, like a record that does not exist. */
export function parseCatalogo(value: string): Catalogo {
  if (!esCatalogo(value)) throw new NotFoundException('No se encontró esa lista.');
  return value;
}

/** The id of the path: a positive whole number, or the same 404 as a value that does not exist. */
export function parseId(value: string): number {
  if (!ID.test(value) || Number(value) > MAX_ID) {
    throw new NotFoundException('No se encontró ese valor.');
  }
  return Number(value);
}

/** A name of a form: only strings, with a ceiling before it is trimmed so a huge text is not worked on. */
function name(value: unknown): { typed: string; problem: string | null } {
  if (typeof value !== 'string') return { typed: '', problem: 'Escribe el nombre.' };
  if (value.length > CATALOGO_NOMBRE_MAX * 2) {
    return { typed: '', problem: validarNombreCatalogo('x'.repeat(CATALOGO_NOMBRE_MAX + 1)) };
  }
  return { typed: value.trim(), problem: validarNombreCatalogo(value) };
}

/** An id that comes in the query or the body: a whole number, as a number or as the text of one. */
function idValue(value: unknown): number | undefined {
  const text = typeof value === 'number' ? String(value) : value;
  if (typeof text !== 'string' || !ID.test(text) || Number(text) > MAX_ID) return undefined;
  return Number(text);
}

export interface ValoresFilter {
  buscar?: string;
  estado?: EstadoCatalogo;
  /** Only the areas: those of this dependencia. */
  dependenciaId?: number;
}

/** The query of GET /catalogos/:catalogo. A value that is not valid is a 400, not an empty list that hides the mistake. */
export function parseValoresFilter(catalogo: Catalogo, query: unknown): ValoresFilter {
  const { buscar, estado, dependencia_id: dependencia } = record(query);
  const filter: ValoresFilter = {};
  const fields: Record<string, string> = {};

  if (buscar !== undefined && buscar !== '') {
    if (typeof buscar !== 'string' || buscar.length > 200)
      fields.buscar = 'La búsqueda es demasiado larga.';
    else if (buscar.trim() !== '') filter.buscar = buscar.trim();
  }
  if (estado !== undefined && estado !== '') {
    if ((ESTADOS_CATALOGO as readonly unknown[]).includes(estado)) {
      filter.estado = estado as EstadoCatalogo;
    } else fields.estado = 'Elige activo o inactivo.';
  }
  if (dependencia !== undefined && dependencia !== '') {
    const id = idValue(dependencia);
    if (catalogo !== CATALOGO_CON_DEPENDENCIA) {
      fields.dependencia_id = 'Solo las áreas se filtran por dependencia.';
    } else if (id === undefined) fields.dependencia_id = 'La dependencia no es válida.';
    else filter.dependenciaId = id;
  }

  if (Object.keys(fields).length > 0) fail(fields);
  return filter;
}

export interface CreateValorDto {
  nombre: string;
  /** Only the areas, and they need it. */
  dependenciaId?: number;
}

/** The body of POST /catalogos/:catalogo, with the message of each field that is wrong. */
export function parseCreateValorDto(catalogo: Catalogo, body: unknown): CreateValorDto {
  const given = record(body);
  const fields: Record<string, string> = {};
  const { typed, problem } = name(given.nombre);
  if (problem) fields.nombre = problem;

  let dependenciaId: number | undefined;
  if (catalogo === CATALOGO_CON_DEPENDENCIA) {
    dependenciaId = idValue(given.dependenciaId);
    if (dependenciaId === undefined) fields.dependenciaId = 'Elige la dependencia del área.';
  }

  if (Object.keys(fields).length > 0) fail(fields);
  return { nombre: typed, ...(dependenciaId === undefined ? {} : { dependenciaId }) };
}

/** The body of PATCH /catalogos/:catalogo/:id: the name. An area does not change its dependencia (HT-11). */
export function parseRenameValorDto(body: unknown): { nombre: string } {
  const { typed, problem } = name(record(body).nombre);
  if (problem) fail({ nombre: problem });
  return { nombre: typed };
}

/** The body of PUT /catalogos/:catalogo/:id/estado. */
export function parseSetEstadoDto(body: unknown): { activo: boolean } {
  const { activo } = record(body);
  if (typeof activo !== 'boolean') fail({ activo: 'Indica si el valor queda activo o inactivo.' });
  return { activo };
}
