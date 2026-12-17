import { inicioPara } from '@inventario/shared';
import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

// Someone who already has a session has nothing to do here: they go to their screen.
export const load: PageServerLoad = ({ locals }) => {
  if (locals.usuario) redirect(303, inicioPara(locals.usuario.rol));
};
