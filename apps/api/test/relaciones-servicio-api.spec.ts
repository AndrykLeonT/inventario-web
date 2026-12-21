// The alta of an aplicacion and of an API with their relations (HU-14) from the outside: real HTTP requests, the real database and the real
// roles of PostgreSQL, and what the listing, the detail and the history say afterwards. What depends on the data is in
// relaciones-servicio.spec.ts; here is the route, the roles and that an alta is one transaction. Like alta-api.spec.ts, this
// spec commits, so it removes what it created at the end with the superuser (the application never deletes).
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { SESSION_COOKIE } from '../src/auth/auth.constants.js';
import { TEST_DATABASE, databaseUrl, readConnection } from '../scripts/lib/create-database.ts';
import { makeUser, startApp, TEST_PASSWORD, type TestUser } from './utils/auth-app.ts';
import { closeDatabase, database } from './utils/transaction.ts';

const MARCA = 'HTTP HU-14';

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
    const tablas = ['servicio', 'proyecto', 'dependencia'];
    // the history of the servicios is under `servicio`, its extension and its relations
    await client.query(
      `DELETE FROM historial_cambios
        WHERE (tabla IN ('servicio', 'aplicacion', 'api', 'base_datos')
               AND registro_id IN (SELECT id FROM servicio WHERE nombre LIKE $1))
           OR (tabla = 'servicio_relacion'
               AND registro_id IN (SELECT r.id FROM servicio_relacion r
                                     JOIN servicio s ON s.id = r.origen_id WHERE s.nombre LIKE $1))
           OR (tabla = 'proyecto' AND registro_id IN (SELECT id FROM proyecto WHERE nombre LIKE $1))
           OR (tabla = 'dependencia' AND registro_id IN (SELECT id FROM dependencia WHERE nombre LIKE $1))`,
      [like],
    );
    await client.query(
      `DELETE FROM servicio_relacion
        WHERE origen_id IN (SELECT id FROM servicio WHERE nombre LIKE $1)
           OR destino_id IN (SELECT id FROM servicio WHERE nombre LIKE $1)`,
      [like],
    );
    for (const tipo of ['aplicacion', 'api', 'base_datos']) {
      await client.query(
        `DELETE FROM ${tipo} WHERE servicio_id IN (SELECT id FROM servicio WHERE nombre LIKE $1)`,
        [like],
      );
    }
    for (const tabla of tablas)
      await client.query(`DELETE FROM ${tabla} WHERE nombre LIKE $1`, [like]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

const proyectoNombre = `Proyecto ${MARCA}`;
let proyectoId = 0;
let apiId = 0;
let baseId = 0;
let appId = 0;

const relacion = (origen: number) =>
  consulta<{ destino_id: number }>(
    'SELECT destino_id FROM servicio_relacion WHERE origen_id = $1 ORDER BY destino_id',
    [origen],
  );
const registros = (answer: Answer, clave: string) =>
  (
    answer.json as {
      relaciones: Record<string, { total: number; registros: { entidad: string; id: number }[] }>;
    }
  ).relaciones[clave]!;

describe('the suggestions and the alta by HTTP', () => {
  it('asks for a session, and the programador is refused the suggestions and the alta', async () => {
    for (const entidad of ['servicio_consumible', 'base_datos']) {
      expect((await get(undefined, `sugerencias?entidad=${entidad}&q=a`)).status).toBe(401);
      const answer = await get(tokens['programador'], `sugerencias?entidad=${entidad}&q=a`);
      expect(answer.status).toBe(403);
    }
  });

  it('creates a proyecto, an API and a base de datos to point to', async () => {
    const proyecto = await post(tokens['dba'], 'inventario/proyecto', {
      nombre: proyectoNombre,
      dependencia: { nombre: `Dependencia ${MARCA}` },
      activo: true,
    });
    expect(proyecto.status).toBe(201);
    proyectoId = idOf(proyecto);
    const api = await post(tokens['dba'], 'inventario/api', {
      nombre: `API ${MARCA}`,
      proyectoId,
      activo: true,
    });
    expect(api.status).toBe(201);
    apiId = idOf(api);
    const bd = await post(tokens['dba'], 'inventario/base_datos', {
      nombre: `BD ${MARCA}`,
      proyectoId,
      respaldos: [],
      activo: true,
    });
    expect(bd.status).toBe(201);
    baseId = idOf(bd);
  });

  it('the suggestions find them with their proyecto, by the type that fits', async () => {
    const q = encodeURIComponent(MARCA);
    const consumibles = await get(tokens['dba'], `sugerencias?entidad=servicio_consumible&q=${q}`);
    expect(consumibles.status).toBe(200);
    expect(consumibles.json).toEqual([{ id: apiId, valor: `API ${MARCA} · ${proyectoNombre}` }]);
    const bases = await get(tokens['admin'], `sugerencias?entidad=base_datos&q=${q}`);
    expect(bases.json).toEqual([{ id: baseId, valor: `BD ${MARCA} · ${proyectoNombre}` }]);
  });

  it('creates an aplicacion that consumes the API and queries the base, and answers 201', async () => {
    const answer = await post(tokens['dba'], 'inventario/aplicacion', {
      nombre: `Aplicación ${MARCA}`,
      proyectoId,
      consume: [apiId],
      consulta: [baseId],
      activo: true,
    });
    expect(answer.status).toBe(201);
    appId = idOf(answer);
    expect((await relacion(appId)).map((r) => r.destino_id)).toEqual([apiId, baseId]);
  });

  it('reads the relations back in both directions', async () => {
    const app = await get(tokens['dba'], `inventario/aplicacion/${appId}`);
    expect(registros(app, 'consume').registros).toEqual([
      expect.objectContaining({ entidad: 'api', id: apiId }),
    ]);
    expect(registros(app, 'consulta').registros).toEqual([
      expect.objectContaining({ entidad: 'base_datos', id: baseId }),
    ]);
    const api = await get(tokens['admin'], `inventario/api/${apiId}`);
    expect(registros(api, 'consumida_por').registros).toEqual([
      expect.objectContaining({ entidad: 'aplicacion', id: appId }),
    ]);
    const bd = await get(tokens['dba'], `inventario/base_datos/${baseId}`);
    expect(registros(bd, 'consultada_por').registros).toEqual([
      expect.objectContaining({ entidad: 'aplicacion', id: appId }),
    ]);
  });

  it('an API that is asked to consume a base de datos is a 400 under «consume», and nothing is created', async () => {
    const answer = await post(tokens['dba'], 'inventario/api', {
      nombre: `Mal hecha ${MARCA}`,
      proyectoId,
      consume: [baseId],
      activo: true,
    });
    expect(answer.status).toBe(400);
    expect(code(answer)).toBe('invalid_request');
    expect(fields(answer)).toEqual({ consume: 'Elige aplicaciones o APIs que existan.' });
    expect(
      await consulta('SELECT id FROM servicio WHERE nombre = $1', [`Mal hecha ${MARCA}`]),
    ).toEqual([]);
  });

  it('a list that is not of ids is a 400, and the programador is refused', async () => {
    const mala = await post(tokens['dba'], 'inventario/aplicacion', {
      nombre: `Lista mala ${MARCA}`,
      proyectoId,
      consume: 'uno',
      activo: true,
    });
    expect(mala.status).toBe(400);
    expect(fields(mala)).toEqual({ consume: 'Elige las aplicaciones y APIs de la lista.' });
    const programador = await post(tokens['programador'], 'inventario/aplicacion', {
      nombre: `Del programador ${MARCA}`,
      proyectoId,
      consume: [apiId],
      activo: true,
    });
    expect(programador.status).toBe(403);
  });
});
