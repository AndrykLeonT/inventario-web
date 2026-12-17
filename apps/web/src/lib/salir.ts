// Sign out from a screen (HU-01): close the session in the server and go to the sign in.
import { goto } from '$app/navigation';
import { cerrarSesion } from '#lib/auth.ts';

export async function salir(): Promise<void> {
  try {
    await cerrarSesion();
  } catch {
    // The session may already be gone (expired); the person leaves in any case.
  }
  await goto('/login', { invalidateAll: true });
}
