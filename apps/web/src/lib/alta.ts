// The alta of a record of the inventory in the browser (HU-07, HU-08, HU-09, HU-10, D-121 to D-124): the call to `POST /api/inventario/:entidad`.
// The forms collect the data and the API decides every rule (D-96); the messages of its fields come back in `ApiError`.
import type {
  AltaApiInput,
  AltaAplicacionInput,
  AltaBaseDatosInput,
  AltaHostInput,
  AltaIpInput,
  AltaProyectoInput,
  AltaRedInput,
  AltaRespuesta,
  AltaServidorInput,
  AltaVlanInput,
  EntidadAlta,
} from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';

export type {
  AltaApiInput,
  AltaAplicacionInput,
  AltaBaseDatosInput,
  AltaHostInput,
  AltaIpInput,
  AltaProyectoInput,
  AltaRedInput,
  AltaRespaldoInput,
  AltaRespuesta,
  AltaServidorInput,
  AltaVlanInput,
} from '@inventario/shared';

export const crearRegistro = (
  entidad: EntidadAlta,
  datos:
    | AltaRedInput
    | AltaVlanInput
    | AltaIpInput
    | AltaHostInput
    | AltaServidorInput
    | AltaProyectoInput
    | AltaAplicacionInput
    | AltaApiInput
    | AltaBaseDatosInput,
  client: ApiClient = api,
) => client.post<AltaRespuesta>(`/inventario/${entidad}`, datos);
