// What the «Panel de indicadores» asks for (HU-37, HU-41). Throws `ApiError`.
import type { Indicadores, IndicadoresSolicitudes } from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';

export const pedirIndicadores = (client: ApiClient = api) =>
  client.get<Indicadores>('/inventario/indicadores');

/** Only the administrador may ask for it. */
export const pedirIndicadoresSolicitudes = (client: ApiClient = api) =>
  client.get<IndicadoresSolicitudes>('/solicitudes/indicadores');
