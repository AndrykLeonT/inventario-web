// The detail of my solicitud (HU-23). Throws `ApiError`.
import type { SolicitudDetalle } from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';

export const pedirSolicitud = (id: number, client: ApiClient = api) =>
  client.get<SolicitudDetalle>(`/solicitudes/${id}`);
