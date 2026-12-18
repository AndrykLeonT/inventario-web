// Mantener catálogos (HT-11) from the outside: real HTTP requests, the real database and the real roles of PostgreSQL.
// What depends on the data is in catalogos.spec.ts; here the routes: who may call each one, what is accepted as input
// and that nothing ends in a 500. The test of the whole cycle (add, rename, deactivate, delete) is the only one that
// commits, and it deletes what it adds.
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SESSION_COOKIE } from '../src/auth/auth.constants.js';
import { CATALOGOS } from '@inventario/shared';
import { makeUser, startApp, TEST_PASSWORD, type TestUser } from './utils/auth-app.ts';
import { removeCommitted } from './utils/committed.ts';
import { closeDatabase, database } from './utils/transaction.ts';

let app: INestApplication;
let base: string;
const users: Record<string, TestUser> = {};
const tokens: Record<string, string> = {};

const JSON_HEADERS = { 'content-type': 'application/json' };

beforeAll(async () => {
  for (const [key, rol] of [
    ['admin', 'administrador'],
    ['dba', 'trabajador'],
    ['programador', 'programador'],
  ] as const) {
    users[key] = await makeUser(`ct.${key}`, rol, { withPassword: true });
  }
  ({ app, base } = await startApp());
  for (const key of Object.keys(users)) tokens[key] = await openSession(users[key]!.usuario);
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
    headers: JSON_HEADERS,
    body: JSON.stringify({ usuario, contrasena: TEST_PASSWORD }),
  });
  expect(answer.status).toBe(200);
  return new RegExp(`^${SESSION_COOKIE}=([A-Za-z0-9_-]{43});`).exec(answer.setCookie[0] ?? '')![1]!;
}

const call = (token: string | undefined, method: string, path: string, body?: unknown) =>
  send(path, {
    method,
    headers: {
      ...(body === undefined ? {} : JSON_HEADERS),
      ...(token ? { cookie: `${SESSION_COOKIE}=${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

const message = (answer: Answer) => (answer.json as { message: string }).message;
const fields = (answer: Answer) => (answer.json as { fields?: Record<string, string> }).fields;
const code = (answer: Answer) => (answer.json as { code: string }).code;

/** The six routes, as a person who is not allowed would call them. */
const ROUTES: [string, string, unknown?][] = [
  ['GET', 'catalogos'],
  ['GET', 'catalogos/criticidad'],
  ['POST', 'catalogos/criticidad', { nombre: 'No debe existir HT-11' }],
  ['PATCH', 'catalogos/criticidad/1', { nombre: 'No debe existir HT-11' }],
  ['PUT', 'catalogos/criticidad/1/estado', { activo: false }],
  ['DELETE', 'catalogos/criticidad/1'],
];

describe('who can enter', () => {
  it('asks for a session', async () => {
    for (const [method, path, body] of ROUTES) {
      expect((await call(undefined, method, path, body)).status, `${method} ${path}`).toBe(401);
    }
  });

  it('refuses the programador on every route, without data', async () => {
    for (const [method, path, body] of ROUTES) {
      const answer = await call(tokens.programador, method, path, body);
      expect(answer.status, `${method} ${path}`).toBe(403);
      expect(code(answer)).toBe('forbidden');
    }
  });

  it.each(['dba', 'admin'])('%s: the two lists answer', async (key) => {
    const resumen = await call(tokens[key], 'GET', 'catalogos');
    expect(resumen.status).toBe(200);
    expect((resumen.json as { catalogo: string }[]).map((r) => r.catalogo).sort()).toEqual(
      [...CATALOGOS].sort(),
    );
    for (const catalogo of CATALOGOS) {
      const list = await call(tokens[key], 'GET', `catalogos/${catalogo}`);
      expect(list.status, catalogo).toBe(200);
      for (const value of list.json as Record<string, unknown>[]) {
        expect(value).toMatchObject({
          id: expect.any(Number),
          nombre: expect.any(String),
          activo: expect.any(Boolean),
          enUso: expect.any(Number),
          eliminable: expect.any(Boolean),
        });
      }
    }
  });
});

describe('what is accepted', () => {
  it('answers 404 to a list or a value that does not exist', async () => {
    expect((await call(tokens.dba, 'GET', 'catalogos/usuario')).status).toBe(404);
    expect((await call(tokens.dba, 'GET', 'catalogos/sesion')).status).toBe(404);
    expect((await call(tokens.dba, 'DELETE', 'catalogos/criticidad/abc')).status).toBe(404);
    expect((await call(tokens.dba, 'DELETE', 'catalogos/criticidad/0')).status).toBe(404);
    const missing = await call(tokens.dba, 'DELETE', 'catalogos/criticidad/2000000000');
    expect(missing.status).toBe(404);
    expect(message(missing)).toBe('No se encontró ese valor.');
    expect(
      (await call(tokens.dba, 'PATCH', 'catalogos/criticidad/2000000000', { nombre: 'X' })).status,
    ).toBe(404);
    expect(
      (await call(tokens.dba, 'PUT', 'catalogos/criticidad/2000000000/estado', { activo: true }))
        .status,
    ).toBe(404);
  });

  it('rejects a name that is not valid, with the message of the field', async () => {
    for (const nombre of [undefined, null, 42, '', '   ', 'a'.repeat(151), 'con\u0000control']) {
      const answer = await call(tokens.dba, 'POST', 'catalogos/criticidad', { nombre });
      expect(answer.status, String(nombre)).toBe(400);
      expect(fields(answer)?.nombre, String(nombre)).toBeTruthy();
    }
    const rename = await call(tokens.dba, 'PATCH', 'catalogos/criticidad/1', { nombre: '' });
    expect(rename.status).toBe(400);
    expect(fields(rename)?.nombre).toBe('Escribe el nombre.');
  });

  it('asks for the dependencia of an area, and for a real one', async () => {
    const without = await call(tokens.dba, 'POST', 'catalogos/area', { nombre: 'Sistemas' });
    expect(without.status).toBe(400);
    expect(fields(without)?.dependenciaId).toBe('Elige la dependencia del área.');
    const missing = await call(tokens.dba, 'POST', 'catalogos/area', {
      nombre: 'Sistemas',
      dependenciaId: 2_000_000_000,
    });
    expect(missing.status).toBe(400);
    expect(fields(missing)?.dependenciaId).toBe('Esa dependencia no existe.');
  });

  it('needs a boolean to activate or deactivate', async () => {
    for (const activo of [undefined, 'false', 0, null]) {
      const answer = await call(tokens.dba, 'PUT', 'catalogos/criticidad/1/estado', { activo });
      expect(answer.status, String(activo)).toBe(400);
      expect(fields(answer)?.activo).toBeTruthy();
    }
  });

  it('rejects a filter that is not valid instead of answering an empty list', async () => {
    expect((await call(tokens.dba, 'GET', 'catalogos/criticidad?estado=otro')).status).toBe(400);
    expect((await call(tokens.dba, 'GET', 'catalogos/criticidad?dependencia_id=1')).status).toBe(
      400,
    );
    expect((await call(tokens.dba, 'GET', 'catalogos/area?dependencia_id=abc')).status).toBe(400);
    expect(
      (await call(tokens.dba, 'GET', `catalogos/criticidad?buscar=${'a'.repeat(300)}`)).status,
    ).toBe(400);
  });

  it('takes the filters of the search and the state', async () => {
    const all = (await call(tokens.dba, 'GET', 'catalogos/criticidad')).json as {
      nombre: string;
    }[];
    const found = await call(
      tokens.dba,
      'GET',
      'catalogos/criticidad?buscar=CRITICA&estado=activo',
    );
    expect(found.status).toBe(200);
    expect((found.json as { nombre: string }[]).length).toBeGreaterThan(0);
    expect((found.json as { nombre: string }[]).length).toBeLessThanOrEqual(all.length);
  });
});

describe('the whole cycle', () => {
  it('adds, renames, deactivates and deletes a value, and says why a value in use is not deleted', async () => {
    const created = await call(tokens.dba, 'POST', 'catalogos/estilo_api', {
      nombre: ' Estilo HT-11 ',
    });
    expect(created.status).toBe(201);
    const { id } = created.json as { id: number };
    expect(created.json).toMatchObject({ nombre: 'Estilo HT-11', activo: true, enUso: 0 });

    const repeated = await call(tokens.admin, 'POST', 'catalogos/estilo_api', {
      nombre: 'estilo ht11',
    });
    expect(repeated.status).toBe(409);
    expect(code(repeated)).toBe('nombre_duplicado');
    expect(message(repeated)).toBe('Ya existe un valor con ese nombre.');

    const renamed = await call(tokens.admin, 'PATCH', `catalogos/estilo_api/${id}`, {
      nombre: 'Estilo HT-11 B',
    });
    expect(renamed.status).toBe(200);
    expect(renamed.json).toMatchObject({ id, nombre: 'Estilo HT-11 B' });

    const off = await call(tokens.dba, 'PUT', `catalogos/estilo_api/${id}/estado`, {
      activo: false,
    });
    expect(off.status).toBe(200);
    expect(off.json).toMatchObject({ id, activo: false });

    const removed = await call(tokens.dba, 'DELETE', `catalogos/estilo_api/${id}`);
    expect(removed.status).toBe(204);
    expect((await call(tokens.dba, 'DELETE', `catalogos/estilo_api/${id}`)).status).toBe(404);

    // a value of the seed that the data of the test does not use is deleted only if nobody uses it; one that is used says so
    const usedBy = (await call(tokens.dba, 'GET', 'catalogos/dependencia')).json as {
      id: number;
      enUso: number;
    }[];
    const inUse = usedBy.find((d) => d.enUso > 0);
    if (inUse) {
      const refused = await call(tokens.dba, 'DELETE', `catalogos/dependencia/${inUse.id}`);
      expect(refused.status).toBe(409);
      expect(code(refused)).toBe('en_uso');
    }
  });
});
