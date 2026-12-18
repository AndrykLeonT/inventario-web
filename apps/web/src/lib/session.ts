import type { Rol } from '@inventario/shared';

/** The signed-in user, as the pages need to know it. hooks.server.ts fills it from the server session (HU-01). */
export interface UsuarioSesion {
  /** Lets a screen tell the person's own row from the others (Usuarios, HU-03). */
  id?: number;
  nombre: string;
  rol: Rol;
  /** The initial or temporary password is still in use: the API refuses everything else until it is changed (HU-04). */
  debeCambiarContrasena?: boolean;
}
