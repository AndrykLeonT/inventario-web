// Content-Security-Policy of the web (HT-24, D-107). SvelteKit adds a nonce to its own start-up script on every
// page (`mode: 'auto'`), so scripts are only those of this site and that one: a script that someone manages to write
// into a page does not run. Styles allow `unsafe-inline` because the components draw `style` attributes (a table that
// sets its columns, the position of a dialog); that is far less dangerous than a script, and it is the one concession.
// The values go without quotes: SvelteKit puts them.
//
// The proxy sends the other security headers (`proxy/templates/inventory.conf.template`).
import type { sveltekit } from '@sveltejs/kit/vite';

// SvelteKit does not export the type of its directives; it is read from the options of its plugin.
type Options = NonNullable<Parameters<typeof sveltekit>[0]>;
type Directives = NonNullable<NonNullable<Options['csp']>['directives']>;

export const CSP_DIRECTIVES: Directives = {
  'default-src': ['self'],
  'script-src': ['self'],
  'style-src': ['self', 'unsafe-inline'],
  'img-src': ['self', 'data:'],
  'font-src': ['self'],
  'connect-src': ['self'],
  'object-src': ['none'],
  'base-uri': ['self'],
  'form-action': ['self'],
  'frame-ancestors': ['none'],
};
