// The alta of a proyecto (HU-11) from the outside: real HTTP requests, the real database and the real roles of
// PostgreSQL, and what the listing, the detail and the history say afterwards. What depends on the data is in
// alta-proyecto.spec.ts; here is the route, the roles and that an alta is one transaction. Like alta-api.spec.ts, this
// spec commits, so it removes what it created at the end with the superuser (the application never deletes).
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { SESSION_COOKIE } from '../src/auth/auth.constants.js';
import { TEST_DATABASE, databaseUrl, readConnection } from '../scripts/lib/create-database.ts';
import { makeUser, startApp, TEST_PASSWORD, type TestUser } from './utils/auth-app.ts';
import { closeDatabase, database } from './utils/transaction.ts';

const MARCA = 'HTTP HU-11';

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
    users[key] = await makeUser(`ap.${key}`, rol, { withPassword: true });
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
    await client.query(
      `DELETE FROM historial_cambios
        WHERE (tabla = 'proyecto' AND registro_id IN (SELECT id FROM proyecto WHERE nombre LIKE $1))
           OR (tabla = 'area' AND registro_id IN (SELECT id FROM area WHERE nombre LIKE $1))
           OR (tabla = 'dependencia' AND registro_id IN (SELECT id FROM dependencia WHERE nombre LIKE $1))`,
      [like],
    );
    await client.query('DELETE FROM proyecto WHERE nombre LIKE $1', [like]);
    await client.query('DELETE FROM area WHERE nombre LIKE $1', [like]);
    await client.query('DELETE FROM dependencia WHERE nombre LIKE $1', [like]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

const conNombre = (tabla: 'proyecto' | 'area' | 'dependencia', nombre: string) =>
  consulta<{ id: number }>(`SELECT id FROM ${tabla} WHERE nombre = $1`, [nombre]);

describe('who can enter', () => {
  it('asks for a session, and the programador gets the listing and the detail refused', async () => {
    expect((await get(undefined, 'listados/proyecto')).status).toBe(401);
    expect((await get(undefined, 'inventario/proyecto/1')).status).toBe(401);
    for (const path of [
      'listados/proyecto',
      'inventario/proyecto/1',
      'inventario/proyecto/1/historial',
    ]) {
      const answer = await get(tokens['programador'], path);
      expect(answer.status, path).toBe(403);
      expect(code(answer)).toBe('forbidden');
    }
  });
});

describe('an alta by HTTP', () => {
  const dependenciaNombre = `Dependencia ${MARCA}`;
  const areaNombre = `Área ${MARCA}`;
  let proyectoId = 0;

  it('creates a proyecto with a new dependencia and area, and answers 201 with its id', async () => {
    const answer = await post(tokens['dba'], 'inventario/proyecto', {
      nombre: `Proyecto ${MARCA}`,
      descripcion: 'Creado por HTTP',
      dependencia: { nombre: dependenciaNombre },
      area: { nombre: areaNombre },
      activo: true,
    });
    expect(answer.status).toBe(201);
    proyectoId = idOf(answer);
    expect(proyectoId).toBeGreaterThan(0);
    expect(await conNombre('dependencia', dependenciaNombre)).toHaveLength(1);
    expect(await conNombre('area', areaNombre)).toHaveLength(1);
  });

  it('reads it back in the listing, the detail and the history, with its dependencia and area', async () => {
    const listado = await get(
      tokens['dba'],
      `listados/proyecto?buscar=${encodeURIComponent(MARCA)}`,
    );
    expect(listado.status).toBe(200);
    expect((listado.json as { filas: unknown[] }).filas).toEqual([
      expect.objectContaining({
        id: proyectoId,
        nombre: `Proyecto ${MARCA}`,
        dependencia: dependenciaNombre,
        area: areaNombre,
        servicios: 0,
        solicitudes: 0,
        pendientes: [],
      }),
    ]);
    const detalle = await get(tokens['admin'], `inventario/proyecto/${proyectoId}`);
    expect(detalle.status).toBe(200);
    expect(detalle.json).toMatchObject({
      entidad: 'proyecto',
      titulo: `Proyecto ${MARCA}`,
      datos: { dependencia: dependenciaNombre, area: areaNombre, descripcion: 'Creado por HTTP' },
      relaciones: {},
    });
    const historial = await get(tokens['dba'], `inventario/proyecto/${proyectoId}/historial`);
    expect(historial.status).toBe(200);
    const { cambios, total } = historial.json as {
      cambios: { accion: string; usuario: string | null }[];
      total: number;
    };
    expect(total).toBe(1);
    expect(cambios[0]).toMatchObject({ accion: 'crear', usuario: expect.any(String) });
  });

  it('chooses the dependencia and the area by id the second time', async () => {
    const [dependencia] = await conNombre('dependencia', dependenciaNombre);
    const [area] = await conNombre('area', areaNombre);
    const answer = await post(tokens['admin'], 'inventario/proyecto', {
      nombre: `Segundo ${MARCA}`,
      dependencia: { id: dependencia!.id },
      area: { id: area!.id },
      activo: false,
    });
    expect(answer.status).toBe(201);
    const rows = await consulta<{ estado: string; area_id: number }>(
      'SELECT estado::text AS estado, area_id FROM proyecto WHERE id = $1',
      [idOf(answer)],
    );
    expect(rows[0]).toMatchObject({ estado: 'inactivo', area_id: area!.id });
  });

  it('a name that is taken is a 409 under «nombre»', async () => {
    const answer = await post(tokens['dba'], 'inventario/proyecto', {
      nombre: ` proyecto ${MARCA.toLowerCase()} `,
      dependencia: { nombre: dependenciaNombre },
      activo: true,
    });
    expect(answer.status).toBe(409);
    expect(code(answer)).toBe('nombre_duplicado');
    expect(fields(answer)).toEqual({ nombre: 'Ya existe un proyecto vigente con ese nombre.' });
  });

  it('is one transaction: a refused alta leaves no dependencia or area behind', async () => {
    const [area] = await conNombre('area', areaNombre);
    const nueva = `Nueva dependencia ${MARCA}`;
    const answer = await post(tokens['dba'], 'inventario/proyecto', {
      nombre: `Atómico ${MARCA}`,
      dependencia: { nombre: nueva },
      area: { id: area!.id }, // an area of another dependencia: refused after the dependencia was added
      activo: true,
    });
    expect(answer.status).toBe(400);
    expect(fields(answer)).toEqual({ area: 'Esa área no es de la dependencia elegida.' });
    expect(await conNombre('dependencia', nueva)).toEqual([]);
    expect(await conNombre('proyecto', `Atómico ${MARCA}`)).toEqual([]);
  });

  it('a body that is not valid is a 400 that names each field', async () => {
    const answer = await post(tokens['dba'], 'inventario/proyecto', {});
    expect(answer.status).toBe(400);
    expect(code(answer)).toBe('invalid_request');
    expect(Object.keys(fields(answer)!).sort()).toEqual(['activo', 'dependencia', 'nombre']);
  });

  it('the programador is refused', async () => {
    const answer = await post(tokens['programador'], 'inventario/proyecto', {
      nombre: `Del programador ${MARCA}`,
      dependencia: { nombre: dependenciaNombre },
      activo: true,
    });
    expect(answer.status).toBe(403);
    expect(await conNombre('proyecto', `Del programador ${MARCA}`)).toEqual([]);
  });
});
