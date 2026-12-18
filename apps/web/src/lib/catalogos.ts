// Mantener catálogos from the browser (HU-05, HT-11): what /api/catalogos answers and the calls to change a value.
// Every call throws `ApiError`; its `fields` say which field of the dialog is wrong.
import type { Catalogo, CatalogoResumen, CatalogoValor, EstadoCatalogo } from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';

export type { CatalogoResumen, CatalogoValor } from '@inventario/shared';

export interface ValoresFiltro {
  buscar?: string;
  estado?: EstadoCatalogo | '';
  /** Only the areas: those of this dependencia. */
  dependenciaId?: number;
}

/** The side selector: the 13 catalogs by group, with how many values each has. */
export const listarResumen = (client: ApiClient = api) =>
  client.get<CatalogoResumen[]>('/catalogos');

export function listarValores(
  catalogo: Catalogo,
  filtro: ValoresFiltro = {},
  client: ApiClient = api,
) {
  const query = new URLSearchParams();
  if (filtro.buscar?.trim()) query.set('buscar', filtro.buscar.trim());
  if (filtro.estado) query.set('estado', filtro.estado);
  if (filtro.dependenciaId !== undefined) query.set('dependencia_id', String(filtro.dependenciaId));
  const text = query.toString();
  return client.get<CatalogoValor[]>(`/catalogos/${catalogo}${text ? `?${text}` : ''}`);
}

export const crearValor = (
  catalogo: Catalogo,
  datos: { nombre: string; dependenciaId?: number },
  client: ApiClient = api,
) => client.post<CatalogoValor>(`/catalogos/${catalogo}`, datos);

export const renombrarValor = (
  catalogo: Catalogo,
  id: number,
  nombre: string,
  client: ApiClient = api,
) => client.patch<CatalogoValor>(`/catalogos/${catalogo}/${id}`, { nombre });

export const cambiarEstadoValor = (
  catalogo: Catalogo,
  id: number,
  activo: boolean,
  client: ApiClient = api,
) => client.put<CatalogoValor>(`/catalogos/${catalogo}/${id}/estado`, { activo });

/** Deletes for real; the API only does it when no record uses the value (D-90). */
export const eliminarValor = (catalogo: Catalogo, id: number, client: ApiClient = api) =>
  client.delete<void>(`/catalogos/${catalogo}/${id}`);
