import { FieldsException } from '../../errors/fields.exception.js';
import { parseDetalleParams } from '../detalle/detalle.dto.js';

/**
 * The parameters and the body of PATCH /inventario/:entidad/:id/estado (HU-45). An entity or an id that cannot exist
 * is a 404, like the detail; the body is `{ activo: true | false }` and nothing else is read from it.
 */
export function parseEstadoDto(entidad: string, id: string, body: unknown) {
  const params = parseDetalleParams(entidad, id);
  const activo =
    typeof body === 'object' && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>)['activo']
      : undefined;
  if (typeof activo !== 'boolean') {
    throw new FieldsException(400, 'invalid_request', 'Hay datos que no son válidos.', {
      activo: 'Indica si el registro queda activo o inactivo.',
    });
  }
  return { ...params, activo };
}
