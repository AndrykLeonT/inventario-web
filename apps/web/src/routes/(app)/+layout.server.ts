import type { LayoutServerLoad } from './$types';

// The user comes from the session (HT-04 fills `locals.usuario`). Until then it is null and the frame
// is shown without menu: nobody is given a role that was not proven.
export const load: LayoutServerLoad = ({ locals }) => ({ usuario: locals.usuario ?? null });
