// Global application types (https://svelte.dev/docs/kit/types#app.d.ts).
import type { UsuarioSesion } from '#lib/session.ts';

declare global {
  namespace App {
    // interface Error {}
    interface Locals {
      /** Signed-in user, set by hooks.server.ts; undefined without a valid session. */
      usuario?: UsuarioSesion;
    }
    // interface PageData {}
    // interface PageState {}
    // interface Platform {}
  }
}

export {};
