import { esEntidadConOrigen, NOTAS_MAX, type OrigenAlta } from '@inventario/shared';
import { FieldsException } from '../../errors/fields.exception.js';

const esId = (n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 2_147_483_647;

/** `origen` and `motivoCreacion` of the body of an alta; the other entities do not have them. */
export function parseOrigen(
  entidad: string,
  body: unknown,
): { origen?: OrigenAlta; motivoCreacion?: string } {
  if (!esEntidadConOrigen(entidad)) return {};
  const dato = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  const escrito = dato['motivoCreacion'];
  const motivo = typeof escrito === 'string' ? escrito.trim() : '';
  const invalido = (campo: string, mensaje: string) =>
    new FieldsException(400, 'invalid_request', mensaje, { [campo]: mensaje });
  if (motivo.length > NOTAS_MAX) {
    throw invalido('motivoCreacion', `Escribe como máximo ${NOTAS_MAX} caracteres.`);
  }

  const origen = dato['origen'];
  if (origen === undefined || origen === null) {
    return motivo === '' ? {} : { motivoCreacion: motivo };
  }
  const { solicitudId, tarjetaId } = origen as Record<string, unknown>;
  const conTarjeta = entidad !== 'proyecto';
  if (!esId(solicitudId) || (conTarjeta ? !esId(tarjetaId) : tarjetaId !== undefined)) {
    throw invalido('origen', 'Elige la solicitud y la tarjeta.');
  }
  return {
    origen: { solicitudId, ...(conTarjeta && { tarjetaId: tarjetaId as number }) },
  };
}
