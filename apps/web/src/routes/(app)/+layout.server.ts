import { error, redirect } from '@sveltejs/kit';
import { decidirAcceso } from '#lib/server/access.ts';
import type { LayoutServerLoad } from './$types';

// Every screen of the application passes here, the ones that do not exist yet included (see `[...rest]`).
//  1. Without a session the person goes to the sign in (HU-01); the user comes from hooks.server.ts, which asked the
//     API who the session belongs to.
//  2. With a temporary password the person goes to Mi cuenta (HU-04).
//  3. With a session, a screen that the role does not include is a 403 (HU-02). The error is thrown from this layout
//     so that `+error.svelte` draws it inside the frame of the application, with the menu of the role.
// What the person may see of the data is still the API's and the database's to decide (D-97).
export const load: LayoutServerLoad = async ({ parent, url }) => {
  const { usuario } = await parent();
  if (!usuario) redirect(303, '/login');
  // With the initial or temporary password the only screen that opens is Mi cuenta (HU-04); the API refuses the
  // rest as well (`password_change_required`).
  if (usuario.debeCambiarContrasena && url.pathname !== '/mi-cuenta') redirect(303, '/mi-cuenta');
  if (decidirAcceso(usuario, url.pathname) === 'denegado') {
    error(403, 'No tienes acceso a esta pantalla');
  }
  return { usuario };
};
