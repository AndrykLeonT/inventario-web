// Creating what a solicitud asks (HU-44.2, HU-30.1). Throws `ApiError`.
import type { EntidadConOrigen, SolicitudParaCrear } from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';

export const pedirParaCrear = (entidad: EntidadConOrigen, client: ApiClient = api) =>
  client.get<SolicitudParaCrear[]>(`/solicitudes/para-crear?entidad=${entidad}`);
