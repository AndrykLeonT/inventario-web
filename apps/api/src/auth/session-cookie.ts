import { SESSION_COOKIE } from './auth.constants.js';

/** What is needed of an Express response; keeps these functions independent of the platform and testable. */
export interface CookieResponse {
  cookie(name: string, value: string, options: Record<string, unknown>): unknown;
  clearCookie(name: string, options: Record<string, unknown>): unknown;
}

// Not readable by JavaScript (HttpOnly), only over HTTPS (Secure; localhost counts as secure for browsers),
// not sent from other sites' forms (Lax). No Max-Age: it is a browser-session cookie, and the real expiry is
// the one of the server (SESSION_IDLE_MINUTES).
const COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' } as const;

export function setSessionCookie(response: CookieResponse, token: string): void {
  response.cookie(SESSION_COOKIE, token, COOKIE_OPTIONS);
}

export function clearSessionCookie(response: CookieResponse): void {
  response.clearCookie(SESSION_COOKIE, COOKIE_OPTIONS);
}

/** The session token that the request carries, if any. Other cookies are ignored. */
export function readSessionToken(request: { headers: { cookie?: string } }): string | undefined {
  const header = request.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator > 0 && part.slice(0, separator).trim() === SESSION_COOKIE) {
      return part.slice(separator + 1).trim() || undefined;
    }
  }
  return undefined;
}
