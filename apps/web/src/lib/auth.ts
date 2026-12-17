// Sign in and sign out from the browser (HU-01). The API creates and deletes the session cookie itself
// (httpOnly): the web never sees the token.
import { inicioPara, type Rol } from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';

/** What `POST /api/auth/login` answers about who just signed in. */
export interface LoginAnswer {
  id: number;
  nombreCompleto: string;
  rol: Rol;
  debeCambiarContrasena: boolean;
}

/** Signs in and returns the screen the person lands on. Throws `ApiError` (message in Spanish) if it fails. */
export async function iniciarSesion(
  usuario: string,
  contrasena: string,
  client: ApiClient = api,
): Promise<string> {
  const who = await client.post<LoginAnswer>('/auth/login', { usuario, contrasena });
  return inicioPara(who.rol);
}

/** Closes the session in the server. The caller goes to the sign in afterwards. */
export function cerrarSesion(client: ApiClient = api): Promise<void> {
  return client.post<void>('/auth/logout');
}
