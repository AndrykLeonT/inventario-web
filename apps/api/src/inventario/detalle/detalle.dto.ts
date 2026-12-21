import { NotFoundException } from '@nestjs/common';
import { esEntidadListado, type EntidadListado } from '@inventario/shared';

const ID = /^[1-9]\d{0,9}$/;
const MAX_ID = 2_147_483_647;
const NOT_FOUND = 'No se encontró ese registro.';

/**
 * The parameters of GET /inventario/:entidad/:id. An entity that does not exist, or an id that cannot be one, is a
 * record that does not exist: 404, the same answer for both, and nothing reaches the query.
 */
export function parseDetalleParams(
  entidad: string,
  id: string,
): { entidad: EntidadListado; id: number } {
  if (!esEntidadListado(entidad) || !ID.test(id) || Number(id) > MAX_ID) {
    throw new NotFoundException(NOT_FOUND);
  }
  return { entidad, id: Number(id) };
}

export { NOT_FOUND };
