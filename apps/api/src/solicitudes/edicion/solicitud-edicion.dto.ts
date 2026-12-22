import {
  MENSAJE_SIN_TARJETAS,
  validarDatosGenerales,
  type CambiosSolicitud,
} from '@inventario/shared';
import { FieldsException } from '../../errors/fields.exception.js';
import { datosGenerales, tarjeta, type Errores } from '../alta/solicitud-alta.dto.js';

const esPositivo = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2_147_483_647;

const objeto = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};

/** The body of PUT /solicitudes/:id (HU-24): `{ version, datosGenerales, tarjetas }`, with the errors of the alta. */
export function parseCambiosSolicitud(body: unknown): CambiosSolicitud {
  const dato = objeto(body);
  const errores: Errores = {};
  const version = dato['version'];
  if (!esPositivo(version)) errores['version'] = 'Vuelve a cargar la página para editar.';
  const generales = datosGenerales(dato['datosGenerales'], errores);
  Object.assign(errores, { ...validarDatosGenerales(generales), ...errores });

  const lista = Array.isArray(dato['tarjetas']) ? (dato['tarjetas'] as unknown[]) : [];
  if (lista.length === 0) errores['tarjetas'] = MENSAJE_SIN_TARJETAS;
  const vistas = new Set<number>();
  const tarjetas = lista.map((item, i) => {
    const id = objeto(item)['id'];
    if (id !== undefined && (!esPositivo(id) || vistas.has(id))) {
      errores[`tarjetas.${i}.id`] = 'Vuelve a cargar la página para editar.';
    }
    if (esPositivo(id)) vistas.add(id);
    const leida = tarjeta(item, `tarjetas.${i}`, errores, id !== undefined);
    return leida && { ...leida, ...(esPositivo(id) && { id }) };
  });

  if (Object.keys(errores).length > 0) {
    throw new FieldsException(400, 'invalid_request', 'Hay datos que no son válidos.', errores);
  }
  return {
    version: version as number,
    datosGenerales: generales,
    tarjetas: tarjetas as CambiosSolicitud['tarjetas'],
  };
}
