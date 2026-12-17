import type { LayoutServerLoad } from './$types';

// Who is signed in, for the whole application. The error screens (403, 404) need it to draw the frame with the menu
// of the role: `(app)` is not a parent of `+error.svelte`, this layout is.
export const load: LayoutServerLoad = ({ locals }) => ({ usuario: locals.usuario ?? null });
