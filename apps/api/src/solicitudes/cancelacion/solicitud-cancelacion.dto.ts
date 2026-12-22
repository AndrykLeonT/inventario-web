import { COMENTARIOS_MAX } from '@inventario/shared';
import { FieldsException } from '../../errors/fields.exception.js';

export interface Cancelacion {
  /** The one that was read: cancelling over another one is refused. */
  version: number;
  motivo?: string;
}

/** The body of POST /solicitudes/:id/cancelar (HU-25): `{ version, motivo? }`. */
export function parseCancelacion(body: unknown): Cancelacion {
  const dato = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  const errores: Record<string, string> = {};
  const version = dato['version'];
  if (
    typeof version !== 'number' ||
    !Number.isInteger(version) ||
    version < 1 ||
    version > 2_147_483_647
  ) {
    errores['version'] = 'Vuelve a cargar la página para cancelar.';
  }
  const escrito = dato['motivo'];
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
  return { version: version as number, ...(motivo !== '' && { motivo }) };
}
