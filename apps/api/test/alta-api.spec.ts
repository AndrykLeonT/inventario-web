// The alta of a red and a VLAN (HU-07) from the outside: real HTTP requests, the real database and the real roles of
// PostgreSQL. What depends on the data is in alta.spec.ts; here the route: who may call it, what is a 404 and a 400, and
// that an alta is one transaction (a failure leaves nothing behind). This is the one spec of the alta that commits, so
// it removes what it created at the end, with the superuser (nothing is ever deleted by the application).
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SESSION_COOKIE } from '../src/auth/auth.constants.js';
import { makeUser, startApp, TEST_PASSWORD, type TestUser } from './utils/auth-app.ts';
import pg from 'pg';
import { TEST_DATABASE, databaseUrl, readConnection } from '../scripts/lib/create-database.ts';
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
    users[key] = await makeUser(`al.${key}`, rol, { withPassword: true });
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
const code = (answer: Answer) => (answer.json as { code: string }).code;

/** The ids of what the spec committed, to remove it. */
const creados = { redes: [] as number[], vlans: [] as number[], fortis: [] as number[] };

const adminClient = () =>
  new pg.Client({ connectionString: databaseUrl(readConnection().adminUrl, TEST_DATABASE) });

async function eliminarCreados(): Promise<void> {
  const client = adminClient();
  await client.connect();
  try {
    await client.query('BEGIN');
    // replica: the triggers that forbid DELETE (and the history that is append-only) do not fire
    await client.query('SET LOCAL session_replication_role = replica');
    await client.query(
      `DELETE FROM historial_cambios
        WHERE (tabla = 'vlan' AND registro_id = ANY($1)) OR (tabla = 'red' AND registro_id = ANY($2))
           OR (tabla = 'forti' AND registro_id = ANY($3))`,
      [creados.vlans, creados.redes, creados.fortis],
    );
    await client.query('DELETE FROM vlan WHERE id = ANY($1)', [creados.vlans]);
    await client.query('DELETE FROM red WHERE id = ANY($1)', [creados.redes]);
    await client.query('DELETE FROM forti WHERE id = ANY($1)', [creados.fortis]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

async function fortisConNombre(nombre: string): Promise<number[]> {
  const client = adminClient();
  await client.connect();
  try {
    const { rows } = await client.query<{ id: number }>('SELECT id FROM forti WHERE nombre = $1', [
      nombre,
    ]);
    return rows.map((r) => r.id);
  } finally {
    await client.end();
  }
}

const post = (token: string | undefined, path: string, body: unknown) =>
  send(path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { cookie: `${SESSION_COOKIE}=${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
const fields = (answer: Answer) => (answer.json as { fields?: Record<string, string> }).fields;

const valido = (extra: Record<string, unknown> = {}) => ({
  nombre: 'Red API HU-07',
  forti: { nombre: 'Forti API HU-07' },
  activo: true,
  ...extra,
});

describe('who can enter', () => {
  it('asks for a session', async () => {
    for (const entidad of ['red', 'vlan']) {
      expect((await post(undefined, `inventario/${entidad}`, valido())).status, entidad).toBe(401);
    }
  });

  it('refuses the programador before reading the body', async () => {
    for (const entidad of ['red', 'vlan']) {
      const answer = await post(tokens['programador'], `inventario/${entidad}`, valido());
      expect(answer.status, entidad).toBe(403);
      expect(code(answer)).toBe('forbidden');
    }
  });

  it.each(['ip', 'host_fisico', 'servidor_virtual', 'proyecto', 'RED', 'red%20'])(
    'a kind without alta («%s») is a 404',
    async (entidad) => {
      const answer = await post(tokens['dba'], `inventario/${entidad}`, valido());
      expect(answer.status).toBe(404);
      expect(code(answer)).toBe('not_found');
    },
  );
});

describe('what is not valid is a 400 that names each field', () => {
  it('an empty body', async () => {
    const answer = await post(tokens['dba'], 'inventario/red', {});
    expect(answer.status).toBe(400);
    expect(code(answer)).toBe('invalid_request');
    expect(Object.keys(fields(answer)!).sort()).toEqual(['activo', 'forti', 'nombre']);
  });

  it('a VLAN also needs its red', async () => {
    const answer = await post(tokens['admin'], 'inventario/vlan', valido());
    expect(answer.status).toBe(400);
    expect(fields(answer)).toEqual({ redId: 'Elige una red de la lista.' });
  });

  it('nothing is created by a request that is refused', async () => {
    await post(
      tokens['dba'],
      'inventario/red',
      valido({ forti: { nombre: 'Forti rechazado HU-07' }, segmentoCidr: 'x' }),
    );
    expect(await fortisConNombre('Forti rechazado HU-07')).toEqual([]);
  });
});

describe('an alta that works, and one that fails', () => {
  it('201 with the id of the red, then of its VLAN; the forti is added once', async () => {
    const red = await post(tokens['dba'], 'inventario/red', valido());
    expect(red.status).toBe(201);
    const redId = (red.json as { id: number }).id;
    creados.redes.push(redId);
    const fortis = await fortisConNombre('Forti API HU-07');
    expect(fortis).toHaveLength(1);
    creados.fortis.push(...fortis);

    const vlan = await post(tokens['admin'], 'inventario/vlan', {
      nombre: 'VLAN API HU-07',
      forti: { id: fortis[0] },
      redId,
      puertaEnlace: '10.7.7.1',
      segmentoCidr: '10.7.7.0/24',
      activo: false,
    });
    expect(vlan.status).toBe(201);
    creados.vlans.push((vlan.json as { id: number }).id);

    // and they can be read back with the detail of HU-17
    const detalle = await get(tokens['dba'], `inventario/vlan/${(vlan.json as { id: number }).id}`);
    expect(detalle.status).toBe(200);
    expect(detalle.json).toMatchObject({ titulo: 'VLAN API HU-07', estado: 'inactivo' });
  });

  it('a repeated name is a 409 under «nombre», and the forti that came with it is not added', async () => {
    const answer = await post(
      tokens['dba'],
      'inventario/red',
      valido({ nombre: 'red api hu-07', forti: { nombre: 'Forti que no debe quedar HU-07' } }),
    );
    expect(answer.status).toBe(409);
    expect(code(answer)).toBe('nombre_duplicado');
    expect(fields(answer)).toEqual({ nombre: 'Ya existe una red vigente con ese nombre.' });
    expect(await fortisConNombre('Forti que no debe quedar HU-07')).toEqual([]);
  });
});
