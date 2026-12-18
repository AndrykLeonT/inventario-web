// Seguridad web (HT-24, D-107) from the outside: real HTTP requests to the real configuration of the application
// (`configureApp`), with the real guards and the real database. What is checked here:
//  - CSRF: a request that writes needs the `Origin` (or `Referer`) of the site;
//  - the limit of failed sign ins per address, and that nobody can fake the address;
//  - the limit and the shape of the body, and that no route that writes answers 500 to garbage;
//  - the answers of the API are not kept in a cache, and it does not say that it is Express.
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOGIN_FAILED_MESSAGE as GENERIC } from '../src/auth/auth.service.js';
import { LOGIN_IP_MAX_FAILURES, SESSION_COOKIE } from '../src/auth/auth.constants.js';
import { JSON_BODY_LIMIT } from '../src/app.setup.js';
import { CROSS_SITE_MESSAGE } from '../src/security/origin.guard.js';
import { makeUser, startApp, TEST_PASSWORD, type TestUser } from './utils/auth-app.ts';
import { removeCommitted } from './utils/committed.ts';
import { readRoutes } from './utils/routes.ts';
import { closeDatabase, database } from './utils/transaction.ts';

const SITE = 'https://inventario.test';
let app: INestApplication;
let base: string;
const users: Record<string, TestUser> = {};
let adminToken: string;

beforeAll(async () => {
  users.admin = await makeUser('s.admin', 'administrador', { withPassword: true });
  users.dba = await makeUser('s.dba', 'trabajador', { withPassword: true });
  ({ app, base } = await startApp({ allowedOrigin: SITE }));
  adminToken = await openSession(users.admin.usuario);
});

afterAll(async () => {
  await app?.close();
  await database.run({ rol: 'rol_login' }, (tx) =>
    tx.sesion.deleteMany({ where: { usuario_id: { in: Object.values(users).map((u) => u.id) } } }),
  );
  await removeCommitted().finally(closeDatabase);
});

interface Answer {
  status: number;
  json: Record<string, unknown> | undefined;
  headers: Headers;
}

/** A request. `headers` are added to the JSON ones; `origin: null` sends none. */
async function send(
  method: string,
  path: string,
  {
    body,
    origin = SITE,
    headers = {},
  }: { body?: string; origin?: string | null; headers?: Record<string, string> } = {},
): Promise<Answer> {
  const response = await fetch(`${base}/api${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(origin === null ? {} : { origin }),
      ...headers,
    },
    body,
  });
  const text = await response.text();
  let json: Record<string, unknown> | undefined;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  return { status: response.status, json, headers: response.headers };
}

const login = (usuario: string, contrasena: string, headers: Record<string, string> = {}) =>
  send('POST', '/auth/login', { body: JSON.stringify({ usuario, contrasena }), headers });

async function openSession(usuario: string): Promise<string> {
  const response = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: SITE },
    body: JSON.stringify({ usuario, contrasena: TEST_PASSWORD }),
  });
  expect(response.status).toBe(200);
  return new RegExp(`^${SESSION_COOKIE}=([A-Za-z0-9_-]{43});`).exec(
    response.headers.getSetCookie()[0] ?? '',
  )![1]!;
}

const asAdmin = (method: string, path: string, body?: unknown, origin: string | null = SITE) =>
  send(method, path, {
    body: body === undefined ? undefined : JSON.stringify(body),
    origin,
    headers: { cookie: `${SESSION_COOKIE}=${adminToken}` },
  });

describe('CSRF: the Origin of a request that writes', () => {
  const newUser = (usuario: string) => ({
    nombreCompleto: 'Persona CSRF',
    usuario,
    rol: 'trabajador',
    contrasena: 'Clave-segura-123',
  });
  const exists = async (usuario: string) =>
    (
      (await asAdmin('GET', `/usuarios?buscar=${usuario}`)).json as unknown as { usuario: string }[]
    ).some((u) => u.usuario === usuario);

  it('lets through a request from the site', async () => {
    const answer = await asAdmin('POST', '/usuarios', newUser('s.desde.el.sitio'));
    expect(answer.status).toBe(201);
    const id = answer.json?.id as number;
    // it has to be removed with the rest
    const { trackCommitted } = await import('./utils/committed.ts');
    trackCommitted({ usuarioIds: [id] });
    users.created = { id, usuario: 's.desde.el.sitio' };
  });

  it('refuses another site, even with a valid session, and nothing is done', async () => {
    for (const origin of [
      'https://sitio-malo.test',
      'http://inventario.test', // same host, another scheme
      'https://inventario.test:8443', // same host, another port
      'https://inventario.test.sitio-malo.test', // starts like the site
      'https://sitio-malo.test/https://inventario.test',
      'null', // what a sandboxed page or a redirect sends
      '',
    ]) {
      const answer = await asAdmin('POST', '/usuarios', newUser('s.desde.otro.sitio'), origin);
      expect(answer.status, `Origin: ${origin}`).toBe(403);
      expect(answer.json).toMatchObject({ code: 'forbidden', message: CROSS_SITE_MESSAGE });
    }
    expect(await exists('s.desde.otro.sitio')).toBe(false);
  });

  it('refuses a request without Origin or Referer', async () => {
    const answer = await asAdmin('POST', '/usuarios', newUser('s.sin.origen'), null);
    expect(answer.status).toBe(403);
    expect(await exists('s.sin.origen')).toBe(false);
  });

  it('reads the Referer when there is no Origin', async () => {
    const ok = await send('PUT', `/usuarios/${users.dba!.id}/estado`, {
      body: JSON.stringify({ activo: true }),
      origin: null,
      headers: {
        cookie: `${SESSION_COOKIE}=${adminToken}`,
        referer: `${SITE}/administracion/usuarios?x=1`,
      },
    });
    expect(ok.status).toBe(200);
    const bad = await send('PUT', `/usuarios/${users.dba!.id}/estado`, {
      body: JSON.stringify({ activo: false }),
      origin: null,
      headers: {
        cookie: `${SESSION_COOKIE}=${adminToken}`,
        referer: 'https://sitio-malo.test/inventario.test',
      },
    });
    expect(bad.status).toBe(403);
  });

  it('applies to every method that writes, and to the sign in and the sign out', async () => {
    for (const [method, path] of [
      ['POST', '/auth/login'],
      ['POST', '/auth/logout'],
      ['PUT', '/cuenta/contrasena'],
      ['PATCH', `/usuarios/${users.dba!.id}`],
      ['PUT', `/usuarios/${users.dba!.id}/estado`],
      ['PUT', `/usuarios/${users.dba!.id}/contrasena`],
    ] as const) {
      const answer = await asAdmin(method, path, {}, 'https://sitio-malo.test');
      expect(answer.status, `${method} ${path}`).toBe(403);
    }
    // and a forged logout does not close the session
    expect((await asAdmin('GET', '/auth/me')).status).toBe(200);
  });

  it('does not ask for it to read: a GET works without Origin', async () => {
    expect((await asAdmin('GET', '/usuarios', undefined, null)).status).toBe(200);
    expect((await send('GET', '/probe/public', { origin: null })).status).toBe(200);
  });
});

describe('limit of failed sign ins per address', () => {
  const fail = (ip: string, n = 1) =>
    Promise.all(
      Array.from({ length: n }, (_, i) =>
        login(`no.existe.${ip}.${i}`, 'Mala-clave-123', { 'x-forwarded-for': ip }),
      ),
    );

  it(`blocks the address after ${LOGIN_IP_MAX_FAILURES} failures, even with the right password`, async () => {
    const ip = '10.1.1.1';
    for (const answer of await fail(ip, LOGIN_IP_MAX_FAILURES)) expect(answer.status).toBe(401);

    const blocked = await login(users.dba!.usuario, TEST_PASSWORD, { 'x-forwarded-for': ip });
    expect(blocked.status).toBe(429);
    // the generic message of the sign in: it says nothing about any account
    expect(blocked.json).toMatchObject({ code: 'too_many_requests', message: GENERIC });
    expect((await login('otro.cualquiera', 'x', { 'x-forwarded-for': ip })).status).toBe(429);
  });

  it('does not touch another address', async () => {
    const ok = await login(users.dba!.usuario, TEST_PASSWORD, { 'x-forwarded-for': '10.2.2.2' });
    expect(ok.status).toBe(200);
  });

  it('does not count the sign ins that go well, and a failed one is not counted twice', async () => {
    const ip = '10.3.3.3';
    for (let i = 0; i < LOGIN_IP_MAX_FAILURES + 3; i += 1) {
      expect(
        (await login(users.dba!.usuario, TEST_PASSWORD, { 'x-forwarded-for': ip })).status,
      ).toBe(200);
    }
    for (const answer of await fail(ip, LOGIN_IP_MAX_FAILURES - 1)) expect(answer.status).toBe(401);
    expect((await login(users.dba!.usuario, TEST_PASSWORD, { 'x-forwarded-for': ip })).status).toBe(
      200,
    );
  });

  it('cannot be got around by writing the address: the proxy adds the real one at the end', async () => {
    const real = '10.4.4.4';
    for (const answer of await fail(real, LOGIN_IP_MAX_FAILURES)) expect(answer.status).toBe(401);
    // the person pretends to be somebody else, in front of the address that the proxy adds
    for (const lie of ['9.9.9.9, ', '8.8.8.8, 7.7.7.7, ']) {
      const blocked = await login(users.dba!.usuario, TEST_PASSWORD, {
        'x-forwarded-for': `${lie}${real}`,
      });
      expect(blocked.status, lie).toBe(429);
    }
  });

  it('a failure of the server or a locked account of the person is not what is counted: only a wrong password', async () => {
    const ip = '10.5.5.5';
    // a request that is not valid is a 400, not a failed password
    for (let i = 0; i < LOGIN_IP_MAX_FAILURES + 2; i += 1) {
      const answer = await send('POST', '/auth/login', {
        body: '{}',
        headers: { 'x-forwarded-for': ip },
      });
      expect(answer.status).toBe(400);
    }
    expect((await login(users.dba!.usuario, TEST_PASSWORD, { 'x-forwarded-for': ip })).status).toBe(
      200,
    );
  });
});

describe('the body of the request', () => {
  it(`refuses what is larger than ${JSON_BODY_LIMIT} with a message in Spanish`, async () => {
    const big = JSON.stringify({ usuario: 'x', contrasena: 'a'.repeat(70 * 1024) });
    const answer = await send('POST', '/auth/login', { body: big });
    expect(answer.status).toBe(413);
    expect(answer.json).toMatchObject({
      code: 'invalid_request',
      message: 'Los datos enviados son demasiado grandes.',
    });
  });

  it('answers 400, not 500, to a JSON that is broken', async () => {
    for (const body of ['{', '{"usuario":', 'no es json', '{"a":1}}']) {
      const answer = await send('POST', '/auth/login', { body });
      expect(answer.status, body).toBe(400);
      // the message of the parser ("Unexpected token...") is in English and never reaches the person
      expect(answer.json).toMatchObject({
        code: 'invalid_request',
        message: 'Hay datos que no son válidos.',
      });
    }
  });

  it('a request without a body, such as the sign out, needs no content type', async () => {
    const answer = await send('POST', '/auth/logout');
    expect(answer.status).toBe(204);
  });

  it('refuses a form of any kind before a route reads it, with or without a session', async () => {
    for (const type of ['text/plain', 'multipart/form-data; boundary=x', 'application/xml', '']) {
      const response = await fetch(`${base}/api/usuarios`, {
        method: 'POST',
        headers: {
          ...(type ? { 'content-type': type } : {}),
          origin: SITE,
          cookie: `${SESSION_COOKIE}=${adminToken}`,
        },
        body: 'nombreCompleto=Persona&usuario=forma.html&rol=trabajador&contrasena=Clave-segura-123',
      });
      expect(response.status, type).toBe(415);
    }
    const found = (await asAdmin('GET', '/usuarios?buscar=forma.html'))
      .json as unknown as unknown[];
    expect(found).toEqual([]);
  });

  it('does not read a body that is not JSON (a form of another site sends text or a form)', async () => {
    for (const type of ['text/plain', 'application/x-www-form-urlencoded']) {
      const response = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': type, origin: SITE },
        body: `usuario=${users.dba!.usuario}&contrasena=${TEST_PASSWORD}`,
      });
      // A form of another site never reaches the sign in: the API speaks JSON and nothing else.
      expect(response.status, type).toBe(415);
      expect(await response.json(), type).toMatchObject({
        code: 'invalid_request',
        message: 'El contenido debe enviarse como JSON.',
      });
    }
  });
});

describe('every route that writes validates what it gets', () => {
  const GARBAGE: (string | undefined)[] = [
    undefined,
    '{}',
    '[]',
    '"texto"',
    'null',
    '123',
    'true',
    '{"a":{"b":[1,{"c":null}]}}',
    '{"usuario":{"$ne":null},"contrasena":["x"]}',
    '{"nombreCompleto":{},"rol":[],"contrasena":123,"activo":"si","usuario":null}',
    `{"nombreCompleto":"${'a'.repeat(40_000)}"}`,
    '{"__proto__":{"rol":"administrador"},"constructor":{"prototype":{"x":1}}}',
  ];

  it('finds the routes that write, and the test app serves every one of them', async () => {
    const writes = (await readRoutes()).filter((r) => r.method !== 'GET');
    expect(writes.map((r) => r.route)).toEqual(
      expect.arrayContaining(['POST /usuarios', 'PUT /cuenta/contrasena', 'PATCH /usuarios/:id']),
    );
    for (const route of writes) {
      // The sign out is asked for without the cookie: with it, it would close the session of the rest of the spec.
      const answer = await send(route.method, route.url.replace(/:\w+/g, '1'), {
        body: '{}',
        headers:
          route.route === 'POST /auth/logout' ? {} : { cookie: `${SESSION_COOKIE}=${adminToken}` },
      });
      expect(
        answer.json?.message,
        `${route.route} is not served by the test app: add its module to ProbeModule (test/utils/auth-app.ts)`,
      ).not.toBe('No se encontró lo que buscas.');
    }
  });

  it('answers a 4xx, never a 500, to garbage, on every route that writes', async () => {
    const writes = (await readRoutes()).filter(
      (r) => r.method !== 'GET' && r.route !== 'POST /auth/logout',
    );
    for (const route of writes) {
      for (const body of GARBAGE) {
        const answer = await send(route.method, route.url.replace(/:\w+/g, '1'), {
          body,
          headers: { cookie: `${SESSION_COOKIE}=${adminToken}` },
        });
        expect(answer.status, `${route.route} with ${body?.slice(0, 60)}`).toBeGreaterThanOrEqual(
          400,
        );
        expect(answer.status, `${route.route} with ${body?.slice(0, 60)}`).toBeLessThan(500);
      }
    }
    // and the administrator is still the same one: nothing of that changed a role
    expect((await asAdmin('GET', `/usuarios/${users.admin!.id}`)).json).toMatchObject({
      rol: 'administrador',
    });
  });
});

describe('what the API says about itself', () => {
  it('nothing it answers is kept in a cache', async () => {
    for (const answer of [
      await asAdmin('GET', '/usuarios'),
      await send('GET', '/probe/public'),
      await send('POST', '/auth/login', { body: '{}' }),
      await send('GET', '/ruta-que-no-existe'),
    ]) {
      expect(answer.headers.get('cache-control')).toBe('no-store');
    }
  });

  it('does not announce that it is Express', async () => {
    expect((await send('GET', '/probe/public')).headers.get('x-powered-by')).toBeNull();
  });
});
