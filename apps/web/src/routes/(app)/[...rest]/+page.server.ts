import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

// Any address of the application that no screen answers. It lives inside `(app)` on purpose: this way the layout
// runs first, so a screen that does not exist yet but belongs to another role is a 403 and not a 404 (HU-02).
export const load: PageServerLoad = () => {
  error(404, 'Not found');
};
