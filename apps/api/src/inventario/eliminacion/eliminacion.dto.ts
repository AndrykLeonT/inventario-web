import { FieldsException } from '../../errors/fields.exception.js';
import { parseDetalleParams } from '../detalle/detalle.dto.js';

/**
 * The parameters and the body of POST /inventario/:entidad/:id/restaurar (HU-15). An entity or an id that cannot
 * exist is a 404, like the detail; the body is `{ motivo }`, a text that is not empty.
 */
export function parseRestaurarDto(entidad: string, id: string, body: unknown) {
  const params = parseDetalleParams(entidad, id);
  const motivo =
    typeof body === 'object' && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>)['motivo']
      : undefined;
  if (typeof motivo !== 'string' || motivo.trim() === '') {
    throw new FieldsException(400, 'invalid_request', 'Hay datos que no son válidos.', {
      motivo: 'Escribe el motivo de la restauración.',
    });
  }
  return { ...params, motivo: motivo.trim() };
}
