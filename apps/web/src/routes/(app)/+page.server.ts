import { inicioPara } from '@inventario/shared';
import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

// "/" is the Inicio of the department (design 1.1 and 1.2). The programador has no Inicio: their first screen is
// "Mis solicitudes" (HU-02). HU-02 will also turn away whoever enters a screen of another role.
export const load: PageServerLoad = async ({ parent }) => {
  const { usuario } = await parent();
  if (usuario.rol === 'programador') redirect(303, inicioPara('programador'));
};
