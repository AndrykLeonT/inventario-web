import type { Rol } from '@inventario/shared';

/** The signed-in user, as the pages need to know it. HT-04 fills it from the server session. */
export interface UsuarioSesion {
  nombre: string;
  rol: Rol;
}
