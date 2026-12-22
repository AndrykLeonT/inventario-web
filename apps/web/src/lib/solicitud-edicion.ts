// Editing my solicitud (HU-24): from what was saved to the fields of the three steps, and back. Throws `ApiError`.
import type { CambiosSolicitud, EdicionSolicitud, ValorGuardado } from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';
import { aDatosGenerales, type CapturaDatosGenerales } from '#lib/solicitud-nueva.ts';
import { aTarjeta, tarjetaNueva, type CapturaTarjeta } from '#lib/solicitud-tarjetas.ts';

export const pedirEdicion = (id: number, client: ApiClient = api) =>
  client.get<EdicionSolicitud>(`/solicitudes/${id}/edicion`);

export const guardarEdicion = (id: number, cambios: CambiosSolicitud, client: ApiClient = api) =>
  client.put<{ id: number; version: number }>(`/solicitudes/${id}`, cambios);

const elegido = (valor: ValorGuardado | null) =>
  valor && valor.id !== null ? { id: valor.id, valor: valor.nombre } : null;

export function capturaDeEdicion(solicitud: EdicionSolicitud): CapturaDatosGenerales {
  return {
    numOficio: solicitud.numOficio,
    fechaOficio: solicitud.fechaOficio ?? '',
    dependenciaTexto: solicitud.dependencia.nombre,
    dependencia: elegido(solicitud.dependencia),
    areaTexto: solicitud.area?.nombre ?? '',
    area: elegido(solicitud.area),
    responsable: solicitud.responsable,
    proyectoTexto: solicitud.proyecto.nombre,
    proyecto: elegido(solicitud.proyecto),
    comentarios: solicitud.comentarios ?? '',
  };
}

export function tarjetasDeEdicion(solicitud: EdicionSolicitud): CapturaTarjeta[] {
  return solicitud.tarjetas.map((guardada, i) => {
    const captura = tarjetaNueva(i + 1, guardada.tipo);
    const campos = captura as unknown as Record<string, unknown>;
    for (const [campo, valor] of Object.entries(guardada)) {
      if (campo in captura && campo !== 'tipo') {
        campos[campo] = typeof valor === 'number' ? String(valor) : valor;
      }
    }
    return {
      ...captura,
      id: guardada.id,
      creada: guardada.creada,
      conFecha: guardada.fechaVencimiento !== undefined,
      fecha: guardada.fechaVencimiento ?? '',
      ...(guardada.fechaVencimiento && { fechaGuardada: guardada.fechaVencimiento }),
    };
  });
}

export const armarCambios = (
  version: number,
  captura: CapturaDatosGenerales,
  tarjetas: CapturaTarjeta[],
): CambiosSolicitud => ({
  version,
  datosGenerales: aDatosGenerales(captura),
  tarjetas: tarjetas.map((t) => ({ ...aTarjeta(t), ...(t.id !== undefined && { id: t.id }) })),
});
