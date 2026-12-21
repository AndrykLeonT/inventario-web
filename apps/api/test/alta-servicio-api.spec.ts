// The alta of an aplicacion and of an API (HU-12) from the outside: real HTTP requests, the real database and the real
// roles of PostgreSQL, and what the listing, the detail and the history say afterwards. What depends on the data is in
// alta-servicio.spec.ts; here is the route, the roles and that an alta is one transaction. Like alta-api.spec.ts, this
// spec commits, so it removes what it created at the end with the superuser (the application never deletes).
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { SESSION_COOKIE } from '../src/auth/auth.constants.js';
import { TEST_DATABASE, databaseUrl, readConnection } from '../scripts/lib/create-database.ts';
import { makeUser, startApp, TEST_PASSWORD, type TestUser } from './utils/auth-app.ts';
import { closeDatabase, database } from './utils/transaction.ts';

const MARCA = 'HTTP HU-12';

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
    const tablas = [
      'servicio',
      'aplicacion',
      'api',
      'proyecto',
      'dependencia',
      'criticidad',
      'despliegue',
      'tipo_componente',
      'arquitectura',
      'estilo_api',
    ];
    // the history of the servicios is under `servicio` and under its extension, with the id of the servicio
    await client.query(
      `DELETE FROM historial_cambios
        WHERE (tabla IN ('servicio', 'aplicacion', 'api')
               AND registro_id IN (SELECT id FROM servicio WHERE nombre LIKE $1))
           OR (tabla = 'proyecto' AND registro_id IN (SELECT id FROM proyecto WHERE nombre LIKE $1))
           OR (tabla = 'dependencia' AND registro_id IN (SELECT id FROM dependencia WHERE nombre LIKE $1))
           OR (tabla = 'criticidad' AND registro_id IN (SELECT id FROM criticidad WHERE nombre LIKE $1))
           OR (tabla = 'despliegue' AND registro_id IN (SELECT id FROM despliegue WHERE nombre LIKE $1))
           OR (tabla = 'tipo_componente' AND registro_id IN (SELECT id FROM tipo_componente WHERE nombre LIKE $1))
           OR (tabla = 'arquitectura' AND registro_id IN (SELECT id FROM arquitectura WHERE nombre LIKE $1))
           OR (tabla = 'estilo_api' AND registro_id IN (SELECT id FROM estilo_api WHERE nombre LIKE $1))`,
      [like],
    );
    await client.query(
      `DELETE FROM aplicacion WHERE servicio_id IN (SELECT id FROM servicio WHERE nombre LIKE $1)`,
      [like],
    );
    await client.query(
      `DELETE FROM api WHERE servicio_id IN (SELECT id FROM servicio WHERE nombre LIKE $1)`,
      [like],
    );
    for (const tabla of tablas.filter((t) => !['aplicacion', 'api'].includes(t))) {
      await client.query(`DELETE FROM ${tabla} WHERE nombre LIKE $1`, [like]);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

const conNombre = (tabla: string, nombre: string) =>
  consulta<{ id: number }>(`SELECT id FROM ${tabla} WHERE nombre = $1`, [nombre]);

const proyectoNombre = `Proyecto ${MARCA}`;
let proyectoId = 0;
let aplicacionId = 0;
let apiId = 0;

describe('who can enter', () => {
  it('asks for a session, and the programador gets the listing, the detail and the history refused', async () => {
    for (const entidad of ['aplicacion', 'api']) {
      expect((await post(undefined, `inventario/${entidad}`, {})).status, entidad).toBe(401);
      expect((await get(undefined, `listados/${entidad}`)).status, entidad).toBe(401);
      for (const path of [
        `inventario/${entidad}`,
        `listados/${entidad}`,
        `inventario/${entidad}/1`,
        `inventario/${entidad}/1/historial`,
      ]) {
        const answer =
          path.startsWith('inventario/') && path === `inventario/${entidad}`
            ? await post(tokens['programador'], path, {})
            : await get(tokens['programador'], path);
        expect(answer.status, path).toBe(403);
        expect(code(answer)).toBe('forbidden');
      }
    }
  });
});

describe('an alta by HTTP', () => {
  it('creates a proyecto to hang the servicios from', async () => {
    const answer = await post(tokens['dba'], 'inventario/proyecto', {
      nombre: proyectoNombre,
      dependencia: { nombre: `Dependencia ${MARCA}` },
      activo: true,
    });
    expect(answer.status).toBe(201);
    proyectoId = idOf(answer);
  });

  it('creates an aplicacion with new values of the catalogs, and answers 201 with its id', async () => {
    const answer = await post(tokens['dba'], 'inventario/aplicacion', {
      nombre: `Aplicación ${MARCA}`,
      proyectoId,
      criticidad: { nombre: `Alta ${MARCA}` },
      despliegue: { nombre: `Contenedores ${MARCA}` },
      tipoComponente: { nombre: `Fullstack ${MARCA}` },
      arquitectura: { nombre: `Monolito ${MARCA}` },
      lenguajeFramework: 'Node.js',
      esPropia: true,
      propietario: 'Ana',
      activo: true,
    });
    expect(answer.status).toBe(201);
    aplicacionId = idOf(answer);
    for (const tabla of ['criticidad', 'despliegue', 'tipo_componente', 'arquitectura']) {
      const nombre = {
        criticidad: 'Alta',
        despliegue: 'Contenedores',
        tipo_componente: 'Fullstack',
        arquitectura: 'Monolito',
      }[tabla];
      expect(await conNombre(tabla, `${nombre} ${MARCA}`), tabla).toHaveLength(1);
    }
  });

  it('creates an API', async () => {
    const answer = await post(tokens['admin'], 'inventario/api', {
      nombre: `API ${MARCA}`,
      proyectoId,
      estilo: { nombre: `REST ${MARCA}` },
      versionApi: 'v2',
      activo: false,
    });
    expect(answer.status).toBe(201);
    apiId = idOf(answer);
  });

  it('reads them back in their listings, details, history and in the proyecto', async () => {
    const buscar = encodeURIComponent(MARCA);
    const apps = await get(tokens['dba'], `listados/aplicacion?buscar=${buscar}`);
    expect(apps.status).toBe(200);
    expect((apps.json as { filas: unknown[] }).filas).toEqual([
      expect.objectContaining({
        id: aplicacionId,
        nombre: `Aplicación ${MARCA}`,
        proyecto: proyectoNombre,
        tipo_componente: `Fullstack ${MARCA}`,
        despliegue: `Contenedores ${MARCA}`,
        criticidad: `Alta ${MARCA}`,
      }),
    ]);
    const apis = await get(tokens['dba'], `listados/api?buscar=${buscar}`);
    expect((apis.json as { filas: unknown[] }).filas).toEqual([
      expect.objectContaining({
        id: apiId,
        estilo: `REST ${MARCA}`,
        version_api: 'v2',
        estado: 'inactivo',
      }),
    ]);

    const detalle = await get(tokens['admin'], `inventario/aplicacion/${aplicacionId}`);
    expect(detalle.status).toBe(200);
    expect(detalle.json).toMatchObject({
      entidad: 'aplicacion',
      titulo: `Aplicación ${MARCA}`,
      datos: { proyecto: proyectoNombre, es_propia: true, propietario: 'Ana' },
    });

    const historial = await get(tokens['dba'], `inventario/aplicacion/${aplicacionId}/historial`);
    expect(historial.status).toBe(200);
    const { cambios, total } = historial.json as {
      cambios: { accion: string; usuario: string | null }[];
      total: number;
    };
    expect(total).toBe(1);
    expect(cambios[0]).toMatchObject({ accion: 'crear', usuario: expect.any(String) });

    const proyecto = await get(tokens['dba'], `inventario/proyecto/${proyectoId}`);
    const servicios = (
      proyecto.json as {
        relaciones: Record<string, { registros: { entidad: string; id: number }[] }>;
      }
    ).relaciones['servicios']!.registros;
    expect(servicios.map((s) => [s.entidad, s.id]).sort()).toEqual(
      [
        ['aplicacion', aplicacionId],
        ['api', apiId],
      ].sort(),
    );
  });

  it('an aplicacion asked for as an API is a 404', async () => {
    expect((await get(tokens['dba'], `inventario/api/${aplicacionId}`)).status).toBe(404);
    expect((await get(tokens['dba'], `inventario/api/${aplicacionId}/historial`)).status).toBe(404);
  });

  it('a name that is taken is a 409 under «nombre», and the catalog value typed with it is not left behind', async () => {
    const answer = await post(tokens['dba'], 'inventario/aplicacion', {
      nombre: ` aplicación ${MARCA.toLowerCase()} `,
      proyectoId,
      criticidad: { nombre: `Nueva solo en el rechazo ${MARCA}` },
      activo: true,
    });
    expect(answer.status).toBe(409);
    expect(code(answer)).toBe('nombre_duplicado');
    expect(fields(answer)).toEqual({
      nombre: 'Ya existe una aplicación vigente con ese nombre en ese proyecto.',
    });
    expect(await conNombre('criticidad', `Nueva solo en el rechazo ${MARCA}`)).toEqual([]);
  });

  it('a proyecto that does not exist is a 400 under «proyectoId»', async () => {
    const answer = await post(tokens['dba'], 'inventario/api', {
      nombre: `Sin proyecto ${MARCA}`,
      proyectoId: 2_000_000_000,
      activo: true,
    });
    expect(answer.status).toBe(400);
    expect(fields(answer)).toEqual({ proyectoId: 'Elige un proyecto que exista.' });
  });

  it('a body that is not valid is a 400 that names each field', async () => {
    const answer = await post(tokens['dba'], 'inventario/aplicacion', {});
    expect(answer.status).toBe(400);
    expect(code(answer)).toBe('invalid_request');
    expect(Object.keys(fields(answer)!).sort()).toEqual(['activo', 'nombre', 'proyectoId']);
  });

  it('the programador is refused and nothing is created', async () => {
    const answer = await post(tokens['programador'], 'inventario/aplicacion', {
      nombre: `Del programador ${MARCA}`,
      proyectoId,
      activo: true,
    });
    expect(answer.status).toBe(403);
    expect(await conNombre('servicio', `Del programador ${MARCA}`)).toEqual([]);
  });
});
