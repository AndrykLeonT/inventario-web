import { COMENTARIOS_MAX, type Asignacion } from '@inventario/shared';
import { FieldsException } from '../../errors/fields.exception.js';

const esEntero = (n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 2_147_483_647;

/** The body of POST /solicitudes/:id/asignar (HU-27): `{ version, encargadoId, motivo? }`. */
export function parseAsignacion(body: unknown): Asignacion {
  const dato = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  const errores: Record<string, string> = {};
  const { version, encargadoId, motivo: escrito } = dato;
  if (!esEntero(version)) errores['version'] = 'Vuelve a cargar la página para asignar.';
  if (!esEntero(encargadoId)) errores['encargadoId'] = 'Elige al encargado.';
  if (escrito !== undefined && escrito !== null && typeof escrito !== 'string') {
    errores['motivo'] = 'Escribe un texto.';
  }
  const motivo = typeof escrito === 'string' ? escrito.trim() : '';
  if (motivo.length > COMENTARIOS_MAX) {
    errores['motivo'] = `Escribe como máximo ${COMENTARIOS_MAX} caracteres.`;
  }
  if (Object.keys(errores).length > 0) {
    throw new FieldsException(400, 'invalid_request', 'Hay datos que no son válidos.', errores);
  }
  return {
    version: version as number,
    encargadoId: encargadoId as number,
    ...(motivo !== '' && { motivo }),
  };
}
