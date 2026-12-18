// Gestionar usuarios from the browser (HU-03): what /api/usuarios answers and the calls to change the accounts.
// Every call throws `ApiError`; its `fields` say which field of the form is wrong.
import type { EstadoUsuario, Rol, UsuarioFila } from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';

export type { UsuarioFila } from '@inventario/shared';

export interface UsuariosFiltro {
  buscar?: string;
  rol?: Rol | '';
  estado?: EstadoUsuario | '';
}

export function listarUsuarios(filtro: UsuariosFiltro = {}, client: ApiClient = api) {
  const query = new URLSearchParams();
  if (filtro.buscar?.trim()) query.set('buscar', filtro.buscar.trim());
  if (filtro.rol) query.set('rol', filtro.rol);
  if (filtro.estado) query.set('estado', filtro.estado);
  const text = query.toString();
  return client.get<UsuarioFila[]>(`/usuarios${text ? `?${text}` : ''}`);
}

export const obtenerUsuario = (id: number, client: ApiClient = api) =>
  client.get<UsuarioFila>(`/usuarios/${id}`);

export interface UsuarioNuevo {
  nombreCompleto: string;
  usuario: string;
  rol: Rol;
  contrasena: string;
}

export const crearUsuario = (datos: UsuarioNuevo, client: ApiClient = api) =>
  client.post<UsuarioFila>('/usuarios', datos);

export interface UsuarioCambios {
  nombreCompleto?: string;
  rol?: Rol;
  /** Needed to change the role of another administrator (D-106). */
  contrasenaAdministrador?: string;
}

export const actualizarUsuario = (id: number, cambios: UsuarioCambios, client: ApiClient = api) =>
  client.patch<UsuarioFila>(`/usuarios/${id}`, cambios);

/** Defines a temporary password; the person has to change it at the next sign in. */
export const restablecerContrasena = (id: number, contrasena: string, client: ApiClient = api) =>
  client.put<void>(`/usuarios/${id}/contrasena`, { contrasena });

/** Needs `contrasenaAdministrador` to deactivate another administrator (D-106). */
export const cambiarEstado = (
  id: number,
  activo: boolean,
  contrasenaAdministrador?: string,
  client: ApiClient = api,
) =>
  client.put<UsuarioFila>(`/usuarios/${id}/estado`, {
    activo,
    ...(contrasenaAdministrador === undefined ? {} : { contrasenaAdministrador }),
  });
