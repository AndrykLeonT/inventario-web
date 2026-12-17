// Mi cuenta from the browser (HU-04): what the API of /api/cuenta answers and the calls to change the account.
import type { Rol } from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';

export interface Cuenta {
  nombreCompleto: string;
  usuario: string;
  rol: Rol;
}

export const obtenerCuenta = (client: ApiClient = api) => client.get<Cuenta>('/cuenta');

/** Throws `ApiError`; its `fields` say which field is wrong (`actual`, `nueva`). */
export const cambiarContrasena = (actual: string, nueva: string, client: ApiClient = api) =>
  client.put<void>('/cuenta/contrasena', { actual, nueva });

/** Throws `ApiError`; its `fields` say what is wrong with `usuario`. */
export const cambiarUsuario = (usuario: string, client: ApiClient = api) =>
  client.put<{ usuario: string }>('/cuenta/usuario', { usuario });
