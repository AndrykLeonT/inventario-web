// What the «Panel de indicadores» asks for (HU-37). Throws `ApiError`.
import type { Indicadores } from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';

export const pedirIndicadores = (client: ApiClient = api) =>
  client.get<Indicadores>('/inventario/indicadores');
