import type { Algorithm } from '@node-rs/argon2';

// Rules of authentication that do not change with the environment (D-88): they are business rules, so they
// are written here and not in environment variables.

/** A session expires after this long without activity; every request renews it (RNF-SEG-07). */
export const SESSION_IDLE_MINUTES = 60;
export const SESSION_IDLE_MS = SESSION_IDLE_MINUTES * 60_000;

/** How often the expired sessions are deleted. */
export const SESSION_CLEANUP_INTERVAL_MS = 10 * 60_000;

/** Name of the cookie. `__Host-` makes the browser refuse it unless it is Secure, has Path=/ and no Domain. */
export const SESSION_COOKIE = '__Host-sid';

// argon2id with the minimum OWASP recommends: 19 MiB of memory, 2 passes, 1 thread. The library's `Algorithm`
// is a `const enum`, which the build cannot inline, so its value (2 = Argon2id) is written here.
export const ARGON2_OPTIONS = {
  algorithm: 2 as Algorithm,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

/** Failed passwords in a row that lock the account, and for how long (RNF-SEG-04, D-88). */
export const LOGIN_MAX_ATTEMPTS = 5;
export const LOGIN_LOCK_MINUTES = 15;

/** Failed passwords from one address that block its sign ins, and the window they are counted in (HT-24, D-107). */
export const LOGIN_IP_MAX_FAILURES = 20;
export const LOGIN_IP_WINDOW_MS = 15 * 60_000;
