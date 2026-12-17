// Whether whoever is signed in may enter the screen of the address (HU-02). The rules are those of
// `packages/shared` (`rutaPermitida`); this is what hooks.server.ts asks, apart from SvelteKit so it can be tested.
import { rutaPermitida } from '@inventario/shared';
import type { UsuarioSesion } from '#lib/session.ts';

/**
 * 'denegado' only for a signed-in user whose role does not include the screen. Without a session there is nothing
 * to decide here: the screens that need one send the person to /login, and the API refuses the data (401).
 */
export function decidirAcceso(
  usuario: UsuarioSesion | undefined,
  pathname: string,
): 'permitido' | 'denegado' {
  if (!usuario) return 'permitido';
  return rutaPermitida(usuario.rol, pathname) ? 'permitido' : 'denegado';
}
