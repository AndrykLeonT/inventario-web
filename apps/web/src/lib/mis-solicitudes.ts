// "Mis solicitudes" (HU-22): the call and the two views of the design. Throws `ApiError`.
import {
  normalizarTexto,
  ESTADOS_CERRADOS,
  ESTADOS_VIGENTES,
  type SolicitudEstado,
  type SolicitudResumen,
} from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';

export type Vista = 'vigentes' | 'cerradas';

export const VISTAS: { id: Vista; etiqueta: string }[] = [
  { id: 'vigentes', etiqueta: 'Vigentes' },
  { id: 'cerradas', etiqueta: 'Finalizadas y canceladas' },
];

export const estadosDe = (vista: Vista): readonly SolicitudEstado[] =>
  vista === 'vigentes' ? ESTADOS_VIGENTES : ESTADOS_CERRADOS;

export const pedirMisSolicitudes = (client: ApiClient = api) =>
  client.get<SolicitudResumen[]>('/solicitudes');

/** The rows of a view; `estado` empty = all of its states. */
export function filtrar(
  filas: SolicitudResumen[],
  vista: Vista,
  estado: string,
  buscar = '',
): SolicitudResumen[] {
  const estados = estadosDe(vista);
  const texto = normalizarTexto(buscar);
  return filas.filter(
    (f) =>
      estados.includes(f.estado) &&
      (estado === '' || f.estado === estado) &&
      [f.folio, f.proyecto ?? ''].some((valor) => normalizarTexto(valor).includes(texto)),
  );
}
