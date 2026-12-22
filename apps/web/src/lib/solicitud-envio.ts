// Sending a new solicitud (HU-21.3, D-136): the body, the call and where each error of the API goes back to. Throws
// `ApiError`; the screen keeps what was captured.
import type { ErroresDatosGenerales, NuevaSolicitud, SolicitudCreada } from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';
import { aDatosGenerales, type CapturaDatosGenerales } from '#lib/solicitud-nueva.ts';
import { aTarjeta, type CapturaTarjeta } from '#lib/solicitud-tarjetas.ts';

export const armarSolicitud = (
  claveEnvio: string,
  captura: CapturaDatosGenerales,
  tarjetas: CapturaTarjeta[],
): NuevaSolicitud => ({
  claveEnvio,
  datosGenerales: aDatosGenerales(captura),
  tarjetas: tarjetas.map(aTarjeta),
});

export const enviarSolicitud = (nueva: NuevaSolicitud, client: ApiClient = api) =>
  client.post<SolicitudCreada>('/solicitudes', nueva);

const GENERALES = [
  'numOficio',
  'fechaOficio',
  'dependencia',
  'area',
  'responsable',
  'proyecto',
  'comentarios',
] as const;

export interface ErroresEnvio {
  generales: ErroresDatosGenerales;
  /** By the `clave` of each tarjeta, which is how the screen knows them. */
  tarjetas: Record<number, Record<string, string>>;
}

/** The fields that the API refused (`numOficio`, `tarjetas.0.nombre`), for the step that has them. */
export function repartirErrores(
  fields: Record<string, string>,
  tarjetas: CapturaTarjeta[],
): ErroresEnvio {
  const errores: ErroresEnvio = { generales: {}, tarjetas: {} };
  for (const [campo, mensaje] of Object.entries(fields)) {
    const general = GENERALES.find((nombre) => nombre === campo);
    if (general) {
      errores.generales[general] = mensaje;
      continue;
    }
    const [, posicion, propio] = /^tarjetas\.(\d+)\.(\w+)$/.exec(campo) ?? [];
    const tarjeta = posicion === undefined ? undefined : tarjetas[Number(posicion)];
    if (tarjeta && propio) (errores.tarjetas[tarjeta.clave] ??= {})[propio] = mensaje;
  }
  return errores;
}
