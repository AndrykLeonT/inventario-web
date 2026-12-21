// The history of a record of the inventory (HU-19) from the outside: real HTTP requests, the real database and the
// real roles of PostgreSQL. What depends on the data is in historial-detalle.spec.ts; here the route: who may call it,
// that what is not a record is a 404 and what is not a page is a 400, and never a 500. It reads only.
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ENTIDADES_LISTADO } from '@inventario/shared';
import { SESSION_COOKIE } from '../src/auth/auth.constants.js';
import { makeUser, startApp, TEST_PASSWORD, type TestUser } from './utils/auth-app.ts';
import { closeDatabase, database } from './utils/transaction.ts';

let app: INestApplication;
let base: string;
const users: Record<string, TestUser> = {};
const tokens: Record<string, string> = {};

beforeAll(async () => {
  for (const [key, rol] of [
    ['admin', 'administrador'],
    ['dba', 'trabajador'],
    ['programador', 'programador'],
  ] as const) {
    users[key] = await makeUser(`ht.${key}`, rol, { withPassword: true });
  }
  ({ app, base } = await startApp());
  for (const key of Object.keys(users)) tokens[key] = await openSession(users[key]!.usuario);
});

afterAll(async () => {
  await app?.close();
  await database.run({ rol: 'rol_login' }, (tx) =>
    tx.sesion.deleteMany({ where: { usuario_id: { in: Object.values(users).map((u) => u.id) } } }),
  );
  await closeDatabase();
});

interface Answer {
  status: number;
  json: unknown;
  setCookie: string[];
}

async function send(path: string, init: RequestInit = {}): Promise<Answer> {
  const response = await fetch(`${base}/api/${path}`, init);
  const text = await response.text();
  return {
    status: response.status,
    json: text ? JSON.parse(text) : undefined,
    setCookie: response.headers.getSetCookie(),
  };
}

async function openSession(usuario: string): Promise<string> {
  const answer = await send('auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ usuario, contrasena: TEST_PASSWORD }),
  });
  expect(answer.status).toBe(200);
  return new RegExp(`^${SESSION_COOKIE}=([A-Za-z0-9_-]{43});`).exec(answer.setCookie[0] ?? '')![1]!;
}

const get = (token: string | undefined, path: string) =>
  send(path, { headers: token ? { cookie: `${SESSION_COOKIE}=${token}` } : {} });
const code = (answer: Answer) => (answer.json as { code: string }).code;

describe('who can enter', () => {
  it('asks for a session', async () => {
    for (const entidad of ENTIDADES_LISTADO) {
      expect((await get(undefined, `inventario/${entidad}/1/historial`)).status, entidad).toBe(401);
    }
  });

  it('refuses the programador on every entity, before looking for the record', async () => {
    for (const entidad of ENTIDADES_LISTADO) {
      const answer = await get(tokens['programador'], `inventario/${entidad}/1/historial`);
      expect(answer.status, entidad).toBe(403);
      expect(code(answer)).toBe('forbidden');
    }
  });

  it('lets the DBA and the administrador in: a record that does not exist is a 404', async () => {
    for (const key of ['dba', 'admin']) {
      for (const entidad of ENTIDADES_LISTADO) {
        const answer = await get(tokens[key], `inventario/${entidad}/2147483000/historial`);
        expect(answer.status, `${key} ${entidad}`).toBe(404);
        expect(code(answer)).toBe('not_found');
      }
    }
  });
});

describe('what is not a record is a 404', () => {
  it.each([
    ['inventario/proyecto/1/historial', 'an entity that is not of the infrastructure'],
    ['inventario/ip/0/historial', 'zero'],
    ['inventario/ip/abc/historial', 'text'],
    ['inventario/ip/01/historial', 'with zeros on the left'],
    ['inventario/ip/2147483648/historial', 'larger than an integer'],
    ['inventario/IP/1/historial', 'capital letters'],
  ])('%s (%s)', async (path) => {
    const answer = await get(tokens['dba'], path);
    expect(answer.status).toBe(404);
    expect(code(answer)).toBe('not_found');
  });
});

describe('what is not a page is a 400 that names it', () => {
  it.each([
    ['pagina=0', 'pagina'],
    ['pagina=-1', 'pagina'],
    ['pagina=abc', 'pagina'],
    ['pagina=1.5', 'pagina'],
    ['pagina=99999999', 'pagina'],
    ['tamano=500', 'tamano'],
    ['pagina=2&pagina=3', 'pagina'],
  ])('%s', async (query, field) => {
    const answer = await get(tokens['dba'], `inventario/ip/1/historial?${query}`);
    expect(answer.status).toBe(400);
    expect(code(answer)).toBe('invalid_request');
    expect(Object.keys((answer.json as { fields: object }).fields)).toContain(field);
  });

  it('a good page reaches the record: a 404 only the database could give', async () => {
    const answer = await get(tokens['admin'], 'inventario/ip/2147483000/historial?pagina=3');
    expect(answer.status).toBe(404);
  });
});
