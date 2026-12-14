// Global application types (https://svelte.dev/docs/kit/types#app.d.ts).
import type { UsuarioSesion } from '#lib/session.ts';

declare global {
  namespace App {
    // interface Error {}
    interface Locals {
      /** Signed-in user; HT-04 sets it in hooks.server.ts. Until then it is always undefined. */
      usuario?: UsuarioSesion;
    }
    // interface PageData {}
    // interface PageState {}
    // interface Platform {}
  }
}

export {};
