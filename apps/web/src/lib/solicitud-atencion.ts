// My assignments (HU-28) and the detail of who attends (HU-54). Throws `ApiError`.
import type { SolicitudAsignada, SolicitudAtencion } from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';

export const pedirAsignadas = (client: ApiClient = api) =>
  client.get<SolicitudAsignada[]>('/solicitudes/asignadas');

export const pedirAtencion = (id: number, client: ApiClient = api) =>
  client.get<SolicitudAtencion>(`/solicitudes/${id}/atencion`);
