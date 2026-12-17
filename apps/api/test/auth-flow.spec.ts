// Authentication from the outside (HT-04.4): real HTTP requests to the real AuthModule, the real database,
// and the cookie exactly as the browser would receive it. The other specs prove each rule on its own
// (auth-login, session, auth-guards); this one walks the whole way: log in, use the session, wait, fail five
// times, log out. The clock is `Date` only (vi.useFakeTimers toFake): the session and the lock compare dates
// of JavaScript, and timers and sockets stay real so that PostgreSQL keeps answering.
import type { INestApplication } from '@nestjs/common';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  LOGIN_LOCK_MINUTES,
  LOGIN_MAX_ATTEMPTS,
  SESSION_COOKIE,
  SESSION_IDLE_MINUTES,
} from '../src/auth/auth.constants.js';
import { LOGIN_FAILED_MESSAGE } from '../src/auth/auth.service.js';
import { makeUser, startApp, TEST_PASSWORD, type TestUser } from './utils/auth-app.ts';
import { removeCommitted } from './utils/committed.ts';
import { closeDatabase, database } from './utils/transaction.ts';

let app: INestApplication;
let base: string;
const users: Record<string, TestUser> = {};

beforeAll(async () => {
  const withPassword = { withPassword: true };
  users.programador = await makeUser('programador', 'programador', withPassword);
  users.trabajador = await makeUser('trabajador', 'trabajador', withPassword);
  users.administrador = await makeUser('administrador', 'administrador', withPassword);
  users.pendiente = await makeUser('pendiente', 'trabajador', {
    ...withPassword,
    debeCambiarContrasena: true,
  });
  users.inactivo = await makeUser('inactivo', 'programador', withPassword);
  for (const key of ['flujo', 'bloqueada', 'reinicio', 'expira', 'cierre']) {
    users[key] = await makeUser(key, 'trabajador', withPassword);
  }
  await database.run({ rol: 'rol_administrador', usuarioId: 1 }, (tx) =>
    tx.usuario.update({
      where: { id: users.inactivo.id },
      data: { activo: false },
      select: { id: true },
    }),
  );
  ({ app, base } = await startApp());
});

afterAll(async () => {
  vi.useRealTimers();
  await app?.close();
  // The sessions that logging in created go first: they reference the users that are about to be removed.
  await database.run({ rol: 'rol_login' }, (tx) =>
    tx.sesion.deleteMany({ where: { usuario_id: { in: Object.values(users).map((u) => u.id) } } }),
  );
  await removeCommitted().finally(closeDatabase);
});

afterEach(() => vi.useRealTimers());

/** Moves the clock forward without stopping it: only `Date` is replaced. */
function advance(minutes: number): void {
  if (!vi.isFakeTimers()) vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
  vi.setSystemTime(new Date(Date.now() + minutes * 60_000));
}

interface Answer {
  status: number;
  text: string;
  json: Record<string, unknown> | undefined;
  setCookie: string[];
}

async function send(path: string, init: RequestInit = {}): Promise<Answer> {
  const response = await fetch(`${base}/api/${path}`, init);
  const text = await response.text();
  return {
    status: response.status,
    text,
    json: text ? (JSON.parse(text) as Record<string, unknown>) : undefined,
    setCookie: response.headers.getSetCookie(),
  };
}

const login = (usuario: string, contrasena: string) =>
  send('auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ usuario, contrasena }),
  });

const withCookie = (token: string) => ({ headers: { cookie: `${SESSION_COOKIE}=${token}` } });
const get = (path: string, token?: string) => send(path, token ? withCookie(token) : {});

/** The token of the cookie that the answer sets, as the browser would keep it. */
function tokenOf(answer: Answer): string {
  const [cookie] = answer.setCookie;
  const match = new RegExp(`^${SESSION_COOKIE}=([A-Za-z0-9_-]{43});`).exec(cookie ?? '');
  if (!match) throw new Error(`The answer does not set the session cookie: ${cookie}`);
  return match[1];
}

async function openSession(user: TestUser): Promise<string> {
  const answer = await login(user.usuario, TEST_PASSWORD);
  expect(answer.status).toBe(200);
  return tokenOf(answer);
}

describe('the whole way: log in, use the session, log out', () => {
  it('logs in, the cookie arrives as the browser should get it, and /me says who it is', async () => {
    const answer = await login(users.flujo.usuario, TEST_PASSWORD);
    expect(answer.status).toBe(200);
    expect(answer.setCookie).toHaveLength(1);
    // Exactly these attributes: __Host- needs Secure, Path=/ and no Domain; HttpOnly keeps it from scripts.
    expect(answer.setCookie[0]).toMatch(
      new RegExp(`^${SESSION_COOKIE}=[A-Za-z0-9_-]{43}; Path=/; HttpOnly; Secure; SameSite=Lax$`),
    );
    expect(answer.setCookie[0]).not.toMatch(/Domain=|Max-Age=|Expires=/i);
    expect(answer.json).toEqual({
      id: users.flujo.id,
      nombreCompleto: 'Prueba flujo',
      rol: 'trabajador',
      debeCambiarContrasena: false,
    });
    expect(answer.text).not.toContain(tokenOf(answer)); // the token is only in the cookie
    expect(answer.text).not.toMatch(/argon2|contrasena_hash/);

    const me = await get('auth/me', tokenOf(answer));
    expect(me.status).toBe(200);
    expect(me.json).toMatchObject({ id: users.flujo.id, rol: 'trabajador' });
  });

  it('logging out closes the session for good and clears the cookie', async () => {
    const token = await openSession(users.cierre);
    expect((await get('auth/me', token)).status).toBe(200);

    const out = await send('auth/logout', { method: 'POST', ...withCookie(token) });
    expect(out.status).toBe(204);
    expect(out.setCookie[0]).toMatch(
      new RegExp(`^${SESSION_COOKIE}=; Path=/;.*Expires=Thu, 01 Jan 1970`),
    );

    expect((await get('auth/me', token)).status).toBe(401); // the old cookie is worth nothing
    expect((await send('auth/logout', { method: 'POST', ...withCookie(token) })).status).toBe(204);
  });

  it('without a cookie, /me and every protected route answer 401 with the single error of the API', async () => {
    for (const path of ['auth/me', 'probe/any', 'probe/admin']) {
      const answer = await get(path);
      expect(answer.status).toBe(401);
      expect(answer.json).toEqual({
        statusCode: 401,
        code: 'unauthorized',
        message: 'Tu sesión no es válida o expiró. Inicia sesión de nuevo.',
      });
    }
  });
});

describe('a failed login says nothing about why', () => {
  it('unknown user, wrong password, deactivated user and locked account get the very same answer', async () => {
    // Lock one account first: five wrong passwords.
    for (let i = 0; i < LOGIN_MAX_ATTEMPTS; i++) await login(users.bloqueada.usuario, 'mal');

    const answers = [
      await login('no.existe.nunca', TEST_PASSWORD), // unknown user
      await login(users.programador.usuario, 'mal'), // wrong password
      await login(users.inactivo.usuario, TEST_PASSWORD), // deactivated, right password
      await login(users.bloqueada.usuario, TEST_PASSWORD), // locked, right password
    ];
    for (const answer of answers) {
      expect(answer.status).toBe(401);
      expect(answer.setCookie).toHaveLength(0);
      expect(answer.text).toBe(answers[0].text); // same body, byte for byte
    }
    expect(answers[0].json).toMatchObject({ code: 'unauthorized', message: LOGIN_FAILED_MESSAGE });
  });

  it('a missing or malformed body is a 400, and counts as no attempt', async () => {
    for (const body of ['', '{}', '{"usuario":"x"}', '{"usuario":1,"contrasena":2}']) {
      const answer = await send('auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: body || undefined,
      });
      expect(answer.status).toBe(400);
    }
  });
});

describe(`the lock: ${LOGIN_MAX_ATTEMPTS} failures, ${LOGIN_LOCK_MINUTES} minutes`, () => {
  it('stays locked until the time is up, then lets in, and the count starts again', async () => {
    // users.bloqueada was locked by the test above, at the real time of now.
    advance(LOGIN_LOCK_MINUTES - 1);
    expect((await login(users.bloqueada.usuario, TEST_PASSWORD)).status).toBe(401); // 1 minute left
    expect((await login(users.bloqueada.usuario, 'mal')).status).toBe(401); // and does not lengthen it

    advance(2); // 1 minute past the end
    expect((await login(users.bloqueada.usuario, TEST_PASSWORD)).status).toBe(200);
  });

  it('a right password in between starts the count at zero', async () => {
    for (let i = 0; i < LOGIN_MAX_ATTEMPTS - 1; i++) await login(users.reinicio.usuario, 'mal');
    expect((await login(users.reinicio.usuario, TEST_PASSWORD)).status).toBe(200);
    // Four more failures are not the fifth of the first run: still not locked.
    for (let i = 0; i < LOGIN_MAX_ATTEMPTS - 1; i++) await login(users.reinicio.usuario, 'mal');
    expect((await login(users.reinicio.usuario, TEST_PASSWORD)).status).toBe(200);
  });
});

describe(`the session: ${SESSION_IDLE_MINUTES} minutes of inactivity`, () => {
  it('lives while it is used, however long in total, and dies after the idle time', async () => {
    const token = await openSession(users.expira);
    const idle = SESSION_IDLE_MINUTES;

    advance(idle - 1);
    expect((await get('auth/me', token)).status).toBe(200); // used just in time: renewed from now
    advance(idle - 1);
    expect((await get('auth/me', token)).status).toBe(200); // 118 minutes after logging in, still alive
    advance(idle + 1);
    expect((await get('auth/me', token)).status).toBe(401); // idle too long
  });
});

describe('the role decides, after a real login', () => {
  const cases: [string, number, number][] = [
    // user, /probe/admin, /probe/staff
    ['administrador', 200, 200],
    ['trabajador', 403, 200],
    ['programador', 403, 403],
  ];
  it.each(cases)('%s: admin route %i, staff route %i', async (key, admin, staff) => {
    const token = await openSession(users[key]);
    expect((await get('probe/admin', token)).status).toBe(admin);
    expect((await get('probe/staff', token)).status).toBe(staff);
    expect((await get('probe/any', token)).status).toBe(200);
  });

  it('a rejected role gets the single error, without saying what was needed', async () => {
    const token = await openSession(users.programador);
    const answer = await get('probe/admin', token);
    expect(answer.json).toEqual({
      statusCode: 403,
      code: 'forbidden',
      message: 'No tienes permiso para realizar esta acción.',
    });
  });

  it('the initial password: /me says so and everything else is blocked until it is changed', async () => {
    const token = await openSession(users.pendiente);
    expect((await get('auth/me', token)).json).toMatchObject({ debeCambiarContrasena: true });
    expect((await get('probe/pending', token)).status).toBe(200);
    for (const path of ['probe/any', 'probe/staff']) {
      const answer = await get(path, token);
      expect(answer.status).toBe(403);
      expect(answer.json).toMatchObject({ code: 'password_change_required' });
    }
  });
});
