import {
  ACCIONES_DE_ESTADO,
  COMENTARIOS_MAX,
  NOTAS_MAX,
  type AccionDeEstado,
  type CambioDeEstado,
  type CambioDeNotas,
} from '@inventario/shared';
import { FieldsException } from '../../errors/fields.exception.js';

const objeto = (body: unknown) =>
  (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;

const esVersion = (n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 2_147_483_647;

const rechazar = (errores: Record<string, string>) => {
  if (Object.keys(errores).length > 0) {
    throw new FieldsException(400, 'invalid_request', 'Hay datos que no son válidos.', errores);
  }
};

/** The body of POST /solicitudes/:id/estado (HU-29): `{ version, accion, motivo?, encargadoId? }`. */
export function parseCambioDeEstado(body: unknown): CambioDeEstado {
  const { version, accion, motivo: escrito, encargadoId } = objeto(body);
  const errores: Record<string, string> = {};
  if (!esVersion(version)) errores['version'] = 'Vuelve a cargar la página.';
  if (typeof accion !== 'string' || !Object.hasOwn(ACCIONES_DE_ESTADO, accion)) {
    errores['accion'] = 'Elige una acción.';
  }
  if (escrito !== undefined && escrito !== null && typeof escrito !== 'string') {
    errores['motivo'] = 'Escribe un texto.';
  }
  const motivo = typeof escrito === 'string' ? escrito.trim() : '';
  if (motivo.length > COMENTARIOS_MAX) {
    errores['motivo'] = `Escribe como máximo ${COMENTARIOS_MAX} caracteres.`;
  }
  if (encargadoId !== undefined && (accion !== 'reabrir' || !esVersion(encargadoId))) {
    errores['encargadoId'] = 'Elige a una persona.';
  }
  if ((accion === 'pendiente' || accion === 'reabrir') && motivo === '')
    errores['motivo'] = 'Escribe el motivo para continuar.';
  rechazar(errores);
  return {
    version: version as number,
    accion: accion as AccionDeEstado,
    ...(motivo !== '' && { motivo }),
    ...(encargadoId !== undefined && { encargadoId: encargadoId as number }),
  };
}

/** The body of PUT /solicitudes/:id/notas (HU-31): `{ version, notas }`. */
export function parseCambioDeNotas(body: unknown): CambioDeNotas {
  const { version, notas } = objeto(body);
  const errores: Record<string, string> = {};
  if (!esVersion(version)) errores['version'] = 'Vuelve a cargar la página.';
  if (typeof notas !== 'string') errores['notas'] = 'Escribe un texto.';
  else if (notas.trim().length > NOTAS_MAX) {
    errores['notas'] = `Las notas no pueden pasar de ${NOTAS_MAX} caracteres.`;
  }
  rechazar(errores);
  return { version: version as number, notas: (notas as string).trim() };
}
