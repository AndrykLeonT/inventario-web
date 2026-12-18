// Who is signed in, as hooks.server.ts learns it from the API (HU-01).
import { describe, expect, it, vi } from 'vitest';
import { fetchSessionUser } from './session-user.ts';

const answering = (status: number, body?: unknown): typeof fetch =>
  vi.fn(
    async () => new Response(body === undefined ? null : JSON.stringify(body), { status }),
  ) as unknown as typeof fetch;

const ME = {
  id: 3,
  nombreCompleto: 'Luis Mendoza',
  rol: 'trabajador',
  debeCambiarContrasena: false,
};

describe('fetchSessionUser', () => {
  it('without a cookie it does not even ask the API', async () => {
    const send = answering(200, ME);
    await expect(fetchSessionUser(null, 'http://api:3000', send)).resolves.toBeUndefined();
    expect(send).not.toHaveBeenCalled();
  });

  it('passes the cookie of the request to /api/auth/me and returns who the session belongs to', async () => {
    const send = answering(200, ME);
    const user = await fetchSessionUser('__Host-sid=abc', 'http://api:3000/', send);
    expect(user).toEqual({
      id: 3,
      nombre: 'Luis Mendoza',
      rol: 'trabajador',
      debeCambiarContrasena: false,
    });
    const [url, init] = vi.mocked(send).mock.calls[0]!;
    expect(url).toBe('http://api:3000/api/auth/me');
    expect(init?.headers).toMatchObject({ cookie: '__Host-sid=abc' });
  });

  it('keeps the mark of the temporary password', async () => {
    const user = await fetchSessionUser(
      'c=1',
      'http://api:3000',
      answering(200, { ...ME, debeCambiarContrasena: true }),
    );
    expect(user?.debeCambiarContrasena).toBe(true);
  });

  it('an expired or invalid session (401) is no session', async () => {
    const send = answering(401, { statusCode: 401, code: 'unauthorized', message: 'x' });
    await expect(fetchSessionUser('c=1', 'http://api:3000', send)).resolves.toBeUndefined();
  });

  it('an API that is down or answers nonsense is no session, and never throws', async () => {
    const down = vi.fn(async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    await expect(fetchSessionUser('c=1', 'http://api:3000', down)).resolves.toBeUndefined();
    await expect(
      fetchSessionUser('c=1', 'http://api:3000', answering(503)),
    ).resolves.toBeUndefined();
    await expect(
      fetchSessionUser(
        'c=1',
        'http://api:3000',
        answering(200, { rol: 'root', nombreCompleto: 'X' }),
      ),
    ).resolves.toBeUndefined();
    await expect(
      fetchSessionUser('c=1', 'http://api:3000', answering(200, { rol: 'trabajador' })),
    ).resolves.toBeUndefined();
  });
});
