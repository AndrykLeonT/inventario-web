// Assigning a solicitud (HU-27): the two calls. Throws `ApiError`.
import type { Asignacion, Encargado } from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';

export const pedirEncargados = (client: ApiClient = api) =>
  client.get<Encargado[]>('/solicitudes/encargados');

export const asignarSolicitud = (id: number, datos: Asignacion, client: ApiClient = api) =>
  client.post<{ id: number; version: number }>(`/solicitudes/${id}/asignar`, datos);
