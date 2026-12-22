import { NotFoundException } from '@nestjs/common';
import { esEntidadEdicion, type EntidadEdicion } from '@inventario/shared';
import { FieldsException } from '../../errors/fields.exception.js';
import { parseAltaDto, type AltaInput } from '../alta/alta.dto.js';
import { NOT_FOUND, parseDetalleParams } from '../detalle/detalle.dto.js';

/** The moment that the form was given, in milliseconds and UTC: `2026-12-21T20:15:03.123Z`. */
const INSTANTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** The parameters of GET /inventario/:entidad/:id/edicion: a type that cannot be edited or an id that cannot be one is a 404. */
export function parseEdicionParams(
  entidad: string,
  id: string,
): { entidad: EntidadEdicion; id: number } {
  const params = parseDetalleParams(entidad, id);
  if (!esEntidadEdicion(params.entidad)) throw new NotFoundException(NOT_FOUND);
  return { entidad: params.entidad, id: params.id };
}

/**
 * The body of PUT /inventario/:entidad/:id (HU-49): the same as the alta, with `actualizadoEn` (what GET gave). The
 * state is not edited here (it changes with Activar o Inactivar, HU-45), so `activo` is not asked: the alta
 * validation gets a fixed one that the edit never writes.
 */
export function parseEdicionDto(
  entidad: string,
  id: string,
  body: unknown,
): { id: number; alta: AltaInput; actualizadoEn: string } {
  const params = parseEdicionParams(entidad, id);
  const dato = typeof body === 'object' && body !== null && !Array.isArray(body) ? body : {};
  const { actualizadoEn, ...resto } = dato as Record<string, unknown>;
  if (typeof actualizadoEn !== 'string' || !INSTANTE.test(actualizadoEn)) {
    throw new FieldsException(400, 'invalid_request', 'Hay datos que no son válidos.', {
      actualizadoEn: 'Recarga la página para editar este registro.',
    });
  }
  const alta = parseAltaDto(params.entidad, { ...resto, activo: true });
  return { id: params.id, alta, actualizadoEn };
}
