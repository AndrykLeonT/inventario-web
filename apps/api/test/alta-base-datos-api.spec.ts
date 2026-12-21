// The alta of a base de datos with its respaldos (HU-13) from the outside: real HTTP requests, the real database and the real
// roles of PostgreSQL, and what the listing, the detail and the history say afterwards. What depends on the data is in
// alta-base-datos.spec.ts; here is the route, the roles and that an alta is one transaction. Like alta-api.spec.ts, this
// spec commits, so it removes what it created at the end with the superuser (the application never deletes).
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { SESSION_COOKIE } from '../src/auth/auth.constants.js';
import { TEST_DATABASE, databaseUrl, readConnection } from '../scripts/lib/create-database.ts';
import { makeUser, startApp, TEST_PASSWORD, type TestUser } from './utils/auth-app.ts';
import { closeDatabase, database } from './utils/transaction.ts';

const MARCA = 'HTTP HU-13';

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
    const tablas = ['servicio', 'proyecto', 'dependencia', 'criticidad', 'estado_respaldo'];
    // the history of a base is under `servicio`, its extension and each respaldo, with the id of what they belong to
    await client.query(
      `DELETE FROM historial_cambios
        WHERE (tabla IN ('servicio', 'base_datos')
               AND registro_id IN (SELECT id FROM servicio WHERE nombre LIKE $1))
           OR (tabla = 'respaldo_base_datos'
               AND registro_id IN (SELECT r.id FROM respaldo_base_datos r
                                     JOIN servicio s ON s.id = r.base_datos_id WHERE s.nombre LIKE $1))
           OR (tabla = 'proyecto' AND registro_id IN (SELECT id FROM proyecto WHERE nombre LIKE $1))
           OR (tabla = 'dependencia' AND registro_id IN (SELECT id FROM dependencia WHERE nombre LIKE $1))
           OR (tabla = 'criticidad' AND registro_id IN (SELECT id FROM criticidad WHERE nombre LIKE $1))
           OR (tabla = 'estado_respaldo' AND registro_id IN (SELECT id FROM estado_respaldo WHERE nombre LIKE $1))`,
      [like],
    );
    await client.query(
      `DELETE FROM respaldo_base_datos
        WHERE base_datos_id IN (SELECT id FROM servicio WHERE nombre LIKE $1)`,
      [like],
    );
    await client.query(
      `DELETE FROM base_datos WHERE servicio_id IN (SELECT id FROM servicio WHERE nombre LIKE $1)`,
      [like],
    );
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

const conNombre = (tabla: string, nombre: string) =>
  consulta<{ id: number }>(`SELECT id FROM ${tabla} WHERE nombre = $1`, [nombre]);

const proyectoNombre = `Proyecto ${MARCA}`;
let proyectoId = 0;
let baseId = 0;

describe('who can enter', () => {
  it('asks for a session, and the programador gets the listing, the detail, the history and the alta refused', async () => {
    expect((await post(undefined, 'inventario/base_datos', {})).status).toBe(401);
    expect((await get(undefined, 'listados/base_datos')).status).toBe(401);
    const alta = await post(tokens['programador'], 'inventario/base_datos', {});
    expect(alta.status).toBe(403);
    expect(code(alta)).toBe('forbidden');
    for (const path of [
      'listados/base_datos',
      'inventario/base_datos/1',
      'inventario/base_datos/1/historial',
    ]) {
      const answer = await get(tokens['programador'], path);
      expect(answer.status, path).toBe(403);
      expect(code(answer)).toBe('forbidden');
    }
  });
});

describe('an alta by HTTP', () => {
  it('creates a proyecto to hang the base from', async () => {
    const answer = await post(tokens['dba'], 'inventario/proyecto', {
      nombre: proyectoNombre,
      dependencia: { nombre: `Dependencia ${MARCA}` },
      activo: true,
    });
    expect(answer.status).toBe(201);
    proyectoId = idOf(answer);
  });

  it('creates a base de datos with its respaldos and a new state of the respaldo, and answers 201 with its id', async () => {
    const answer = await post(tokens['dba'], 'inventario/base_datos', {
      nombre: `Base ${MARCA}`,
      proyectoId,
      criticidad: { nombre: `Alta ${MARCA}` },
      estadoRespaldo: { nombre: `En revisión ${MARCA}` },
      motor: 'PostgreSQL',
      version: '14.9',
      puerto: '5432',
      enContenedor: false,
      rutaServidor: '/var/lib/postgresql',
      usuarioBd: 'becas_app',
      respaldos: [
        { nombre: `Diario ${MARCA}`, ubicacion: 'Servidor de respaldos', frecuencia: 'Diario' },
        { nombre: `Semanal ${MARCA}`, ruta: '/respaldos/becas' },
      ],
      activo: true,
    });
    expect(answer.status).toBe(201);
    baseId = idOf(answer);
    expect(await conNombre('estado_respaldo', `En revisión ${MARCA}`)).toHaveLength(1);
    expect(await conNombre('criticidad', `Alta ${MARCA}`)).toHaveLength(1);
    expect(
      await consulta('SELECT id FROM respaldo_base_datos WHERE base_datos_id = $1', [baseId]),
    ).toHaveLength(2);
  });

  it('reads it back in its listing, detail, history and in the proyecto', async () => {
    const lista = await get(
      tokens['dba'],
      `listados/base_datos?buscar=${encodeURIComponent(MARCA)}`,
    );
    expect(lista.status).toBe(200);
    expect((lista.json as { filas: unknown[] }).filas).toEqual([
      expect.objectContaining({
        id: baseId,
        nombre: `Base ${MARCA}`,
        proyecto: proyectoNombre,
        motor: 'PostgreSQL',
        version: '14.9',
        estado_respaldo: `En revisión ${MARCA}`,
        estado: 'activo',
      }),
    ]);

    const detalle = await get(tokens['admin'], `inventario/base_datos/${baseId}`);
    expect(detalle.status).toBe(200);
    expect(detalle.json).toMatchObject({
      entidad: 'base_datos',
      titulo: `Base ${MARCA}`,
      datos: { proyecto: proyectoNombre, usuario_bd: 'becas_app', en_contenedor: false },
      respaldos: [
        expect.objectContaining({ nombre: `Diario ${MARCA}`, frecuencia: 'Diario' }),
        expect.objectContaining({ nombre: `Semanal ${MARCA}`, ruta: '/respaldos/becas' }),
      ],
    });

    const historial = await get(tokens['dba'], `inventario/base_datos/${baseId}/historial`);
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
    expect(servicios.map((s) => [s.entidad, s.id])).toEqual([['base_datos', baseId]]);
  });

  it('a base asked for as another kind is a 404', async () => {
    expect((await get(tokens['dba'], `inventario/aplicacion/${baseId}`)).status).toBe(404);
    expect((await get(tokens['dba'], `inventario/api/${baseId}/historial`)).status).toBe(404);
  });

  it('a name that is taken is a 409 under «nombre», and nothing typed with it is left behind', async () => {
    const answer = await post(tokens['dba'], 'inventario/base_datos', {
      nombre: ` base ${MARCA.toLowerCase()} `,
      proyectoId,
      estadoRespaldo: { nombre: `Nuevo solo en el rechazo ${MARCA}` },
      respaldos: [{ nombre: `Respaldo del rechazo ${MARCA}` }],
      activo: true,
    });
    expect(answer.status).toBe(409);
    expect(code(answer)).toBe('nombre_duplicado');
    expect(fields(answer)).toEqual({
      nombre: 'Ya existe una base de datos vigente con ese nombre en ese proyecto.',
    });
    expect(await conNombre('estado_respaldo', `Nuevo solo en el rechazo ${MARCA}`)).toEqual([]);
    expect(
      await consulta('SELECT id FROM respaldo_base_datos WHERE nombre = $1', [
        `Respaldo del rechazo ${MARCA}`,
      ]),
    ).toEqual([]);
  });

  it('a respaldo that is not valid is a 400 under its row, and the base, its state and its other respaldos are not created', async () => {
    const answer = await post(tokens['dba'], 'inventario/base_datos', {
      nombre: `Con respaldo roto ${MARCA}`,
      proyectoId,
      estadoRespaldo: { nombre: `Estado del respaldo roto ${MARCA}` },
      respaldos: [{ nombre: 'Bueno' }, { ubicacion: 'u'.repeat(256) }, {}],
      activo: true,
    });
    expect(answer.status).toBe(400);
    expect(code(answer)).toBe('invalid_request');
    expect(fields(answer)).toEqual({
      'respaldos.1.ubicacion': 'La ubicación no puede pasar de 255 caracteres.',
      'respaldos.2': 'Escribe al menos un dato del respaldo o quita la fila.',
    });
    expect(await conNombre('servicio', `Con respaldo roto ${MARCA}`)).toEqual([]);
    expect(await conNombre('estado_respaldo', `Estado del respaldo roto ${MARCA}`)).toEqual([]);
  });

  it('a proyecto that does not exist is a 400 under «proyectoId»', async () => {
    const answer = await post(tokens['dba'], 'inventario/base_datos', {
      nombre: `Sin proyecto ${MARCA}`,
      proyectoId: 2_000_000_000,
      activo: true,
    });
    expect(answer.status).toBe(400);
    expect(fields(answer)).toEqual({ proyectoId: 'Elige un proyecto que exista.' });
  });

  it('a body that is not valid is a 400 that names each field', async () => {
    const answer = await post(tokens['dba'], 'inventario/base_datos', {});
    expect(answer.status).toBe(400);
    expect(code(answer)).toBe('invalid_request');
    expect(Object.keys(fields(answer)!).sort()).toEqual(['activo', 'nombre', 'proyectoId']);
  });

  it('the programador is refused and nothing is created', async () => {
    const answer = await post(tokens['programador'], 'inventario/base_datos', {
      nombre: `Del programador ${MARCA}`,
      proyectoId,
      activo: true,
    });
    expect(answer.status).toBe(403);
    expect(await conNombre('servicio', `Del programador ${MARCA}`)).toEqual([]);
  });
});
