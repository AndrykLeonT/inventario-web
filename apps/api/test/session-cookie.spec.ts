import { describe, expect, it, vi } from 'vitest';
import { SESSION_COOKIE } from '../src/auth/auth.constants.js';
import {
  clearSessionCookie,
  readSessionToken,
  setSessionCookie,
} from '../src/auth/session-cookie.js';

const response = () => ({ cookie: vi.fn(), clearCookie: vi.fn() });

describe('session cookie', () => {
  it('is __Host-, HttpOnly, Secure, Lax, for the whole site and without Max-Age', () => {
    const res = response();
    setSessionCookie(res, 'token');
    expect(SESSION_COOKIE).toBe('__Host-sid');
    expect(res.cookie).toHaveBeenCalledWith('__Host-sid', 'token', {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
    });
    const options = res.cookie.mock.calls[0]![2] as Record<string, unknown>;
    expect(options).not.toHaveProperty('maxAge');
    expect(options).not.toHaveProperty('domain'); // __Host- forbids it
  });

  it('is cleared with the same attributes, or the browser would keep it', () => {
    const res = response();
    clearSessionCookie(res);
    expect(res.clearCookie).toHaveBeenCalledWith('__Host-sid', {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
    });
  });

  it.each([
    ['__Host-sid=abc', 'abc'],
    ['theme=dark; __Host-sid=abc; lang=es', 'abc'],
    ['  __Host-sid=abc  ;theme=dark', 'abc'],
    ['__Host-sid=a=b', 'a=b'],
  ])('reads the token from %j', (cookie, expected) => {
    expect(readSessionToken({ headers: { cookie } })).toBe(expected);
  });

  it.each([undefined, '', 'theme=dark', 'sid=abc', 'x__Host-sid=abc', '__Host-sid=', '__Host-sid'])(
    'finds no token in %j',
    (cookie) => {
      expect(readSessionToken({ headers: { cookie } })).toBeUndefined();
    },
  );
});
