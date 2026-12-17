import type { Handle } from '@sveltejs/kit/hooks';
import { fetchSessionUser } from '#lib/server/session-user.ts';

/** Where the server of SvelteKit finds the API: the `api` service of Docker Compose, or the local one. */
const apiBaseUrl = () => process.env.API_INTERNAL_URL || 'http://localhost:3000';

// Every request: who is signed in (HU-01). `locals.usuario` is empty without a valid session. What that person may
// enter is decided in the layout of `(app)` (HU-02), not here: an error thrown from this hook is drawn by SvelteKit
// as a bare page, without the frame of the application.
export const handle: Handle = async ({ event, resolve }) => {
  event.locals.usuario = await fetchSessionUser(event.request.headers.get('cookie'), apiBaseUrl());
  return resolve(event);
};
