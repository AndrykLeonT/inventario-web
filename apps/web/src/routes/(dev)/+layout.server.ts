import { dev } from '$app/env';
import { error } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';

// Tools for whoever builds the interface: they do not exist in the production image (404).
export const load: LayoutServerLoad = () => {
  if (!dev) error(404, 'Not found');
};
