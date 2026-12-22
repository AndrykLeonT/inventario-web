// Activate and inactivate (HU-45) from the outside: real HTTP requests, the real database and the real roles of
// PostgreSQL. What depends on the data, in the nine types, is in estado.spec.ts; here are the route, the roles, the
// errors and what the detail and the history say afterwards. Like alta-api.spec.ts, this spec commits, so it removes
// what it created at the end with the superuser (the application never deletes).
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { SESSION_COOKIE } from '../src/auth/auth.constants.js';
import { TEST_DATABASE, databaseUrl, readConnection } from '../scripts/lib/create-database.ts';
import { makeUser, startApp, TEST_PASSWORD, type TestUser } from './utils/auth-app.ts';
import { closeDatabase, database } from './utils/transaction.ts';

const MARCA = 'HTTP HU-45';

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
    users[key] = await makeUser(`as.${key}`, rol, { withPassword: true });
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
const post = (token: string | undefined, path: string, body: unknown) =>
  send(path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { cookie: `${SESSION_COOKIE}=${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
const patch = (token: string | undefined, path: string, body: unknown) =>
  send(path, {
    method: 'PATCH',
    headers: {
      'content-type': 'application/json',
      ...(token ? { cookie: `${SESSION_COOKIE}=${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
const code = (answer: Answer) => (answer.json as { code: string }).code;
const fields = (answer: Answer) => (answer.json as { fields?: Record<string, string> }).fields;
const idOf = (answer: Answer) => (answer.json as { id: number }).id;

const adminClient = () =>
  new pg.Client({ connectionString: databaseUrl(readConnection().adminUrl, TEST_DATABASE) });

/** Runs a query with the superuser; the spec only reads with it, and removes at the end. */
async function consulta<T extends object>(sql: string, params: unknown[] = []): Promise<T[]> {
  const client = adminClient();
  await client.connect();
  try {
    return (await client.query<T>(sql, params)).rows;
  } finally {
    await client.end();
  }
}

/** Everything the spec committed has the mark in its name: that is how it is found and removed. */
async function eliminarCreados(): Promise<void> {
  const client = adminClient();
  await client.connect();
  try {
    await client.query('BEGIN');
    // replica: the triggers that forbid DELETE (and the history that is append-only) do not fire
    await client.query('SET LOCAL session_replication_role = replica');
    const like = `%${MARCA}%`;
    await client.query(
      `DELETE FROM historial_cambios
        WHERE (tabla IN ('servicio', 'aplicacion')
               AND registro_id IN (SELECT id FROM servicio WHERE nombre LIKE $1))
           OR (tabla = 'host_fisico' AND registro_id IN (SELECT id FROM host_fisico WHERE nombre LIKE $1))
           OR (tabla = 'proyecto' AND registro_id IN (SELECT id FROM proyecto WHERE nombre LIKE $1))
           OR (tabla = 'dependencia' AND registro_id IN (SELECT id FROM dependencia WHERE nombre LIKE $1))`,
      [like],
    );
    await client.query(
      `DELETE FROM aplicacion WHERE servicio_id IN (SELECT id FROM servicio WHERE nombre LIKE $1)`,
      [like],
    );
    for (const tabla of ['servicio', 'host_fisico', 'proyecto', 'dependencia'])
      await client.query(`DELETE FROM ${tabla} WHERE nombre LIKE $1`, [like]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

let proyectoId = 0;
let appId = 0;
let hostId = 0;

const estadoDe = async (tabla: string, id: number) =>
  (await consulta<{ estado: string }>(`SELECT estado::text FROM ${tabla} WHERE id = $1`, [id]))[0]
    ?.estado;
const acciones = (tabla: string, id: number) =>
  consulta<{ accion: string }>(
    `SELECT accion::text FROM historial_cambios
      WHERE tabla = $1 AND registro_id = $2 AND accion IN ('activar', 'inactivar') ORDER BY id`,
    [tabla, id],
  );

describe('activate and inactivate by HTTP', () => {
  it('creates what it needs: a proyecto, an aplicación and a host', async () => {
    const proyecto = await post(tokens['dba'], 'inventario/proyecto', {
      nombre: `Proyecto ${MARCA}`,
      dependencia: { nombre: `Dependencia ${MARCA}` },
      activo: true,
    });
    expect(proyecto.status).toBe(201);
    proyectoId = idOf(proyecto);
    const app = await post(tokens['dba'], 'inventario/aplicacion', {
      nombre: `Aplicación ${MARCA}`,
      proyectoId,
      activo: true,
    });
    expect(app.status).toBe(201);
    appId = idOf(app);
    const host = await post(tokens['dba'], 'inventario/host_fisico', {
      nombre: `host ${MARCA}`,
      activo: true,
    });
    expect(host.status).toBe(201);
    hostId = idOf(host);
  });

  it('asks for a session, and the programador is refused', async () => {
    expect(
      (await patch(undefined, `inventario/aplicacion/${appId}/estado`, { activo: false })).status,
    ).toBe(401);
    const answer = await patch(tokens['programador'], `inventario/aplicacion/${appId}/estado`, {
      activo: false,
    });
    expect(answer.status).toBe(403);
    expect(await estadoDe('servicio', appId)).toBe('activo');
  });

  it('the DBA inactivates it, the detail says so, and the history says who', async () => {
    const answer = await patch(tokens['dba'], `inventario/aplicacion/${appId}/estado`, {
      activo: false,
    });
    expect(answer.status).toBe(200);
    expect(answer.json).toEqual({ id: appId, estado: 'inactivo' });
    expect(await estadoDe('servicio', appId)).toBe('inactivo');
    const detalle = await get(tokens['admin'], `inventario/aplicacion/${appId}`);
    expect(detalle.json).toMatchObject({ estado: 'inactivo' });
    expect(await acciones('servicio', appId)).toEqual([{ accion: 'inactivar' }]);
  });

  it('the administrador activates it again', async () => {
    const answer = await patch(tokens['admin'], `inventario/aplicacion/${appId}/estado`, {
      activo: true,
    });
    expect(answer.json).toEqual({ id: appId, estado: 'activo' });
    expect(await acciones('servicio', appId)).toEqual([
      { accion: 'inactivar' },
      { accion: 'activar' },
    ]);
  });

  it('the same state again is a 409 with its code and message', async () => {
    const answer = await patch(tokens['dba'], `inventario/host_fisico/${hostId}/estado`, {
      activo: true,
    });
    expect(answer.status).toBe(409);
    expect(code(answer)).toBe('estado_sin_cambio');
    expect((answer.json as { message: string }).message).toBe('El registro ya está activo.');
    expect(await acciones('host_fisico', hostId)).toEqual([]);
  });

  it('an entity or an id that cannot exist is a 404, and a body that is not valid is a 400', async () => {
    for (const path of [
      'inventario/nada/1/estado',
      'inventario/ip/abc/estado',
      'inventario/ip/0/estado',
      'inventario/ip/2000000000/estado',
    ]) {
      expect((await patch(tokens['dba'], path, { activo: false })).status, path).toBe(404);
    }
    for (const body of [{}, { activo: 'no' }, { activo: null }, [], 'x']) {
      const answer = await patch(tokens['dba'], `inventario/host_fisico/${hostId}/estado`, body);
      expect(answer.status, JSON.stringify(body)).toBe(400);
      // what is not even an object is refused before, without a field
      if (typeof body === 'object' && !Array.isArray(body))
        expect(fields(answer)).toEqual({
          activo: 'Indica si el registro queda activo o inactivo.',
        });
    }
    expect(await estadoDe('host_fisico', hostId)).toBe('activo');
  });

  it('an aplicación is not an API: the type has to be the right one', async () => {
    const answer = await patch(tokens['dba'], `inventario/api/${appId}/estado`, { activo: false });
    expect(answer.status).toBe(404);
    expect(await estadoDe('servicio', appId)).toBe('activo');
  });
});
