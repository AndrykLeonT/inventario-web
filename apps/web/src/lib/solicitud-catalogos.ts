// The lists of the tarjetas of a new solicitud (HU-21.2). Throws `ApiError`; the screen offers to try again.
import type { CatalogosSolicitud } from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';

export const pedirCatalogosSolicitud = (client: ApiClient = api) =>
  client.get<CatalogosSolicitud>('/solicitudes/catalogos');
