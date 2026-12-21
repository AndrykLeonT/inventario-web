// The alta of a record of the inventory in the browser (HU-07, D-121): the call to `POST /api/inventario/:entidad`.
// The forms collect the data and the API decides every rule (D-96); the messages of its fields come back in `ApiError`.
import type { AltaRedInput, AltaRespuesta, AltaVlanInput, EntidadAlta } from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';

export type { AltaRedInput, AltaRespuesta, AltaVlanInput } from '@inventario/shared';

export const crearRegistro = (
  entidad: EntidadAlta,
  datos: AltaRedInput | AltaVlanInput,
  client: ApiClient = api,
) => client.post<AltaRespuesta>(`/inventario/${entidad}`, datos);
