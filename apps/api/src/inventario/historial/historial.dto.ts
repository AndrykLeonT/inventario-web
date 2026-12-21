import { FieldsException } from '../../errors/fields.exception.js';
import { parseDetalleParams } from '../detalle/detalle.dto.js';

const INVALID = 'Hay datos que no son válidos.';
const PAGE = /^[1-9]\d{0,5}$/;

/**
 * The parameters of GET /inventario/:entidad/:id/historial. The entity and the id are the ones of the detail (what is
 * not a record is a 404); `pagina` is a positive whole number, and a wrong one is a 400 that names it.
 */
export function parseHistorialParams(entidad: string, id: string, query: unknown) {
  const registro = parseDetalleParams(entidad, id);
  const params =
    typeof query === 'object' && query !== null ? (query as Record<string, unknown>) : {};
  const fields: Record<string, string> = {};
  let pagina = 1;

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue;
    if (key !== 'pagina') fields[key] = 'Este dato no se reconoce.';
    else if (typeof value !== 'string' || !PAGE.test(value))
      fields[key] = 'Escribe una página válida.';
    else pagina = Number(value);
  }
  if (Object.keys(fields).length > 0)
    throw new FieldsException(400, 'invalid_request', INVALID, fields);
  return { ...registro, pagina };
}
