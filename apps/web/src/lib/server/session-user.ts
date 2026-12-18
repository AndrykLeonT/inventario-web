// Who is signed in, asked to the API (HU-01). The web does not read the session cookie or the database: it passes
// the cookie of the request to `GET /api/auth/me` and believes only what the API answers. The server of SvelteKit
// talks to the API through the internal network of Docker, not through the HTTPS proxy.
import { ROLES, type Rol } from '@inventario/shared';
import type { UsuarioSesion } from '#lib/session.ts';

/** How long to wait for the API before treating the request as having no session (the person goes to the sign in). */
const TIMEOUT_MS = 5_000;

const isRol = (value: unknown): value is Rol => ROLES.includes(value as Rol);

/**
 * The user of the session that `cookie` carries, or undefined if there is none: no cookie, expired or invalid
 * session (401), API down, or an answer that does not have the expected shape. Never throws.
 */
export async function fetchSessionUser(
  cookie: string | null,
  apiBaseUrl: string,
  send: typeof fetch = fetch,
): Promise<UsuarioSesion | undefined> {
  if (!cookie) return undefined;
  try {
    const response = await send(`${apiBaseUrl.replace(/\/+$/, '')}/api/auth/me`, {
      headers: { cookie, accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return undefined;
    const body = (await response.json()) as Record<string, unknown>;
    if (typeof body.nombreCompleto !== 'string' || !isRol(body.rol)) return undefined;
    return {
      id: typeof body.id === 'number' ? body.id : undefined,
      nombre: body.nombreCompleto,
      rol: body.rol,
      debeCambiarContrasena: body.debeCambiarContrasena === true,
    };
  } catch {
    return undefined;
  }
}
