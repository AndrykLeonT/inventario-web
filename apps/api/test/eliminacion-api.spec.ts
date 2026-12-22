// Delete and restore (HU-15) from the outside: real HTTP requests, the real database and the real roles. What depends
// on the data is in eliminacion.spec.ts; here are the routes, the roles and the errors. This spec commits, so it
// removes what it created at the end with the superuser (the application never deletes).
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { SESSION_COOKIE } from '../src/auth/auth.constants.js';
import { TEST_DATABASE, databaseUrl, readConnection } from '../scripts/lib/create-database.ts';
import { makeUser, startApp, TEST_PASSWORD, type TestUser } from './utils/auth-app.ts';
import { closeDatabase, database } from './utils/transaction.ts';

const MARCA = 'HTTP HU-15';

let app: INestApplication;
let base: string;
const users: Record<string, TestUser> = {};
const tokens: Record<string, string> = {};
let hostId = 0;

beforeAll(async () => {
  for (const [key, rol] of [
    ['dba', 'trabajador'],
    ['programador', 'programador'],
  ] as const) {
    users[key] = await makeUser(`el.${key}`, rol, { withPassword: true });
  }
  ({ app, base } = await startApp());
  for (const key of Object.keys(users)) tokens[key] = await openSession(users[key]!.usuario);
});

afterAll(async () => {
  await app?.close();
  await eliminarCreados();
  await database.run({ rol: 'rol_login' }, (tx) =>
    tx.sesion.deleteMany({ where: { usuario_id: { in: Object.values(users).map((u) => u.id) } } }),
  );
  await closeDatabase();
});

async function eliminarCreados(): Promise<void> {
  const client = new pg.Client({
    connectionString: databaseUrl(readConnection().adminUrl, TEST_DATABASE),
  });
  await client.connect();
  try {
    await client.query('BEGIN');
    // replica: the triggers that forbid DELETE (and the history that is append-only) do not fire
    await client.query('SET LOCAL session_replication_role = replica');
    await client.query(
      `DELETE FROM historial_cambios
        WHERE tabla = 'host_fisico' AND registro_id IN (SELECT id FROM host_fisico WHERE nombre LIKE $1)`,
      [`%${MARCA}%`],
    );
    await client.query('DELETE FROM host_fisico WHERE nombre LIKE $1', [`%${MARCA}%`]);
    await client.query('COMMIT');
  } finally {
    await client.end();
  }
}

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

function call(token: string | undefined, method: string, path: string, body?: unknown) {
  return send(path, {
    method,
    headers: {
      ...(body !== undefined && { 'content-type': 'application/json' }),
      ...(token && { cookie: `${SESSION_COOKIE}=${token}` }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
}
const code = (answer: Answer) => (answer.json as { code: string }).code;

describe('delete and restore by HTTP', () => {
  it('creates what it needs', async () => {
    const host = await call(tokens['dba'], 'POST', 'inventario/host_fisico', {
      nombre: `host ${MARCA}`,
      activo: true,
    });
    expect(host.status).toBe(201);
    hostId = (host.json as { id: number }).id;
  });

  it('asks for a session, and the programador is refused in the three routes', async () => {
    const routes = [
      ['GET', `inventario/host_fisico/${hostId}/eliminacion`, undefined],
      ['DELETE', `inventario/host_fisico/${hostId}`, undefined],
      ['POST', `inventario/host_fisico/${hostId}/restaurar`, { motivo: 'x' }],
    ] as const;
    for (const [method, path, body] of routes) {
      expect((await call(undefined, method, path, body)).status, path).toBe(401);
      expect((await call(tokens['programador'], method, path, body)).status, path).toBe(403);
    }
  });

  it('says what will happen, deletes, and the detail and the history say so', async () => {
    const impacto = await call(
      tokens['dba'],
      'GET',
      `inventario/host_fisico/${hostId}/eliminacion`,
    );
    expect(impacto.json).toEqual({
      eliminado: false,
      dependientes: [],
      usadoPor: [],
      padresEliminados: [],
      ip: null,
    });
    const answer = await call(tokens['dba'], 'DELETE', `inventario/host_fisico/${hostId}`);
    expect(answer.status).toBe(200);
    expect(answer.json).toEqual({ id: hostId });
    const detalle = await call(tokens['dba'], 'GET', `inventario/host_fisico/${hostId}`);
    expect(detalle.json).toMatchObject({ eliminado: true });
    const otra = await call(tokens['dba'], 'DELETE', `inventario/host_fisico/${hostId}`);
    expect(otra.status).toBe(409);
    expect(code(otra)).toBe('registro_eliminado');
  });

  it('restoring asks for a reason', async () => {
    const path = `inventario/host_fisico/${hostId}/restaurar`;
    for (const body of [{}, { motivo: '  ' }, { motivo: 3 }]) {
      expect((await call(tokens['dba'], 'POST', path, body)).status, JSON.stringify(body)).toBe(
        400,
      );
    }
    const answer = await call(tokens['dba'], 'POST', path, { motivo: 'Se borró por error' });
    expect(answer.status).toBe(200);
    const otra = await call(tokens['dba'], 'POST', path, { motivo: 'otra vez' });
    expect(otra.status).toBe(409);
    expect(code(otra)).toBe('registro_vigente');
  });

  it('an entity or an id that cannot exist is a 404', async () => {
    for (const path of ['inventario/nada/1', 'inventario/ip/abc', 'inventario/ip/2000000000']) {
      expect((await call(tokens['dba'], 'DELETE', path)).status, path).toBe(404);
    }
  });
});
