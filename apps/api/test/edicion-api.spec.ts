// Editing (HU-49) from the outside: real HTTP requests, the real database and the real roles of PostgreSQL. What
// depends on the data is in edicion.spec.ts; here are the routes, the roles, the errors and the real concurrency (two saves
// at the same time with the same form). Like alta-api.spec.ts, this spec commits, so it removes
// what it created at the end with the superuser (the application never deletes).
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { SESSION_COOKIE } from '../src/auth/auth.constants.js';
import { TEST_DATABASE, databaseUrl, readConnection } from '../scripts/lib/create-database.ts';
import { makeUser, startApp, TEST_PASSWORD, type TestUser } from './utils/auth-app.ts';
import { closeDatabase, database } from './utils/transaction.ts';

const MARCA = 'HTTP HU-49';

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
const put = (token: string | undefined, path: string, body: unknown) =>
  send(path, {
    method: 'PUT',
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
        WHERE (tabla = 'host_fisico' AND registro_id IN (SELECT id FROM host_fisico WHERE nombre LIKE $1))
           OR (tabla = 'red' AND registro_id IN (SELECT id FROM red WHERE nombre LIKE $1))
           OR (tabla = 'forti' AND registro_id IN (SELECT id FROM forti WHERE nombre LIKE $1))`,
      [like],
    );
    // The proyectos that the spec created, with their servicios, relations and catalog values
    const servicios = `SELECT id FROM servicio WHERE proyecto_id IN (SELECT id FROM proyecto WHERE nombre LIKE $1)`;
    await client.query(
      `DELETE FROM historial_cambios
        WHERE (tabla = 'servicio' AND registro_id IN (${servicios}))
           OR (tabla IN ('aplicacion', 'api', 'base_datos') AND registro_id IN (${servicios}))
           OR (tabla = 'respaldo_base_datos' AND registro_id IN (SELECT id FROM respaldo_base_datos WHERE base_datos_id IN (${servicios})))
           OR (tabla = 'proyecto' AND registro_id IN (SELECT id FROM proyecto WHERE nombre LIKE $1))
           OR (tabla = 'area' AND registro_id IN (SELECT id FROM area WHERE nombre LIKE $1))
           OR (tabla = 'dependencia' AND registro_id IN (SELECT id FROM dependencia WHERE nombre LIKE $1))
           OR (tabla = 'servicio_relacion' AND registro_id IN (
                 SELECT id FROM servicio_relacion WHERE origen_id IN (${servicios}) OR destino_id IN (${servicios})))`,
      [like],
    );
    await client.query(
      `DELETE FROM servicio_relacion WHERE origen_id IN (${servicios}) OR destino_id IN (${servicios})`,
      [like],
    );
    await client.query(`DELETE FROM respaldo_base_datos WHERE base_datos_id IN (${servicios})`, [
      like,
    ]);
    for (const tabla of ['aplicacion', 'api', 'base_datos'])
      await client.query(`DELETE FROM ${tabla} WHERE servicio_id IN (${servicios})`, [like]);
    await client.query(
      `DELETE FROM servicio WHERE proyecto_id IN (SELECT id FROM proyecto WHERE nombre LIKE $1)`,
      [like],
    );
    for (const tabla of ['proyecto', 'area', 'dependencia'])
      await client.query(`DELETE FROM ${tabla} WHERE nombre LIKE $1`, [like]);
    for (const tabla of ['host_fisico', 'red', 'forti'])
      await client.query(`DELETE FROM ${tabla} WHERE nombre LIKE $1`, [like]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

let hostId = 0;
let redId = 0;

interface Lectura {
  entidad: string;
  id: number;
  actualizadoEn: string;
  valores: Record<string, unknown>;
}
const leer = async (entidad: string, id: number) =>
  (await get(tokens['dba'], `inventario/${entidad}/${id}/edicion`)).json as Lectura;
const fila = async (tabla: string, id: number) =>
  (
    await consulta<{ nombre: string; descripcion: string | null; estado: string }>(
      `SELECT nombre, descripcion, estado::text FROM ${tabla} WHERE id = $1`,
      [id],
    )
  )[0]!;

describe('editing by HTTP', () => {
  it('creates what it needs: a host and a red', async () => {
    const host = await post(tokens['dba'], 'inventario/host_fisico', {
      nombre: `host ${MARCA}`,
      descripcion: 'Original',
      activo: false,
    });
    expect(host.status).toBe(201);
    hostId = idOf(host);
    const red = await post(tokens['dba'], 'inventario/red', {
      nombre: `Red ${MARCA}`,
      forti: { nombre: `Forti ${MARCA}` },
      activo: true,
    });
    expect(red.status).toBe(201);
    redId = idOf(red);
  });

  it('asks for a session, and the programador is refused both the form and the save', async () => {
    expect((await get(undefined, `inventario/host_fisico/${hostId}/edicion`)).status).toBe(401);
    expect((await put(undefined, `inventario/host_fisico/${hostId}`, {})).status).toBe(401);
    expect(
      (await get(tokens['programador'], `inventario/host_fisico/${hostId}/edicion`)).status,
    ).toBe(403);
    const answer = await put(tokens['programador'], `inventario/host_fisico/${hostId}`, {
      nombre: 'Intento',
      actualizadoEn: '2026-01-01T00:00:00.000Z',
    });
    expect(answer.status).toBe(403);
    expect((await fila('host_fisico', hostId)).nombre).toBe(`host ${MARCA}`);
  });

  it('gives the form what it starts with', async () => {
    const lectura = await leer('host_fisico', hostId);
    expect(lectura).toMatchObject({
      entidad: 'host_fisico',
      id: hostId,
      valores: { nombre: `host ${MARCA}`, descripcion: 'Original', ipId: null },
    });
    expect(lectura.actualizadoEn).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    const red = await leer('red', redId);
    expect(red.valores['forti']).toEqual({ id: expect.any(Number), valor: `Forti ${MARCA}` });
  });

  it('saves with the moment that it was given, does not touch the state, and the detail and the history say so', async () => {
    const { actualizadoEn } = await leer('host_fisico', hostId);
    const answer = await put(tokens['admin'], `inventario/host_fisico/${hostId}`, {
      nombre: `host ${MARCA}`,
      descripcion: 'Editada',
      actualizadoEn,
    });
    expect(answer.status).toBe(200);
    expect(answer.json).toEqual({ id: hostId });
    expect(await fila('host_fisico', hostId)).toMatchObject({
      descripcion: 'Editada',
      estado: 'inactivo',
    });
    const detalle = await get(tokens['dba'], `inventario/host_fisico/${hostId}`);
    expect(detalle.json).toMatchObject({ estado: 'inactivo' });
    const cambios = await consulta<{ campo: string }>(
      `SELECT campo FROM historial_cambios WHERE tabla = 'host_fisico' AND registro_id = $1 AND accion = 'editar'`,
      [hostId],
    );
    expect(cambios.map((c) => c.campo)).toEqual(['descripcion']);
  });

  it('the form that was given before that save is refused with 409 and its message', async () => {
    const viejo = (await leer('host_fisico', hostId)).actualizadoEn;
    // Somebody saves first
    expect(
      (
        await put(tokens['dba'], `inventario/host_fisico/${hostId}`, {
          nombre: `host ${MARCA}`,
          descripcion: 'De otra persona',
          actualizadoEn: viejo,
        })
      ).status,
    ).toBe(200);
    const answer = await put(tokens['admin'], `inventario/host_fisico/${hostId}`, {
      nombre: `host ${MARCA}`,
      descripcion: 'Pisaría lo otro',
      actualizadoEn: viejo,
    });
    expect(answer.status).toBe(409);
    expect(code(answer)).toBe('version_desactualizada');
    expect((await fila('host_fisico', hostId)).descripcion).toBe('De otra persona');
  });

  it('two saves at the same time with the same form: one wins and the other is refused', async () => {
    const { actualizadoEn } = await leer('host_fisico', hostId);
    const guardar = (descripcion: string) =>
      put(tokens['dba'], `inventario/host_fisico/${hostId}`, {
        nombre: `host ${MARCA}`,
        descripcion,
        actualizadoEn,
      });
    const respuestas = await Promise.all([guardar('Primera'), guardar('Segunda')]);
    expect(respuestas.map((r) => r.status).sort()).toEqual([200, 409]);
    const ganadora = respuestas.findIndex((r) => r.status === 200) === 0 ? 'Primera' : 'Segunda';
    expect((await fila('host_fisico', hostId)).descripcion).toBe(ganadora);
  });

  it('an invalid body is a 400 under its field, and a missing moment says to reload', async () => {
    const { actualizadoEn } = await leer('red', redId);
    const sinNombre = await put(tokens['dba'], `inventario/red/${redId}`, {
      forti: { nombre: `Forti ${MARCA}` },
      actualizadoEn,
    });
    expect(sinNombre.status).toBe(400);
    expect(fields(sinNombre)).toHaveProperty('nombre');
    const sinMomento = await put(tokens['dba'], `inventario/red/${redId}`, {
      nombre: `Red ${MARCA}`,
      forti: { nombre: `Forti ${MARCA}` },
    });
    expect(sinMomento.status).toBe(400);
    expect(fields(sinMomento)).toEqual({
      actualizadoEn: 'Recarga la página para editar este registro.',
    });
    expect((await fila('red', redId)).nombre).toBe(`Red ${MARCA}`);
  });

  it('a type that is not edited, a wrong id and a record that does not exist are 404', async () => {
    for (const path of [
      'inventario/solicitud/1/edicion',
      'inventario/nada/1/edicion',
      'inventario/red/abc/edicion',
      'inventario/red/2000000000/edicion',
    ]) {
      expect((await get(tokens['dba'], path)).status, path).toBe(404);
    }
    const answer = await put(tokens['dba'], 'inventario/solicitud/1', {
      nombre: 'X',
      actualizadoEn: '2026-01-01T00:00:00.000Z',
    });
    expect(answer.status).toBe(404);
  });

  it('a deleted record is a 409 for both the form and the save', async () => {
    const { actualizadoEn } = await leer('red', redId);
    const client = adminClient();
    await client.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL session_replication_role = replica');
      await client.query(
        'UPDATE red SET eliminado_en = now(), eliminado_por_id = 1 WHERE id = $1',
        [redId],
      );
      await client.query('COMMIT');
    } finally {
      await client.end();
    }
    const lectura = await get(tokens['dba'], `inventario/red/${redId}/edicion`);
    expect(lectura.status).toBe(409);
    expect(code(lectura)).toBe('registro_eliminado');
    const guardado = await put(tokens['dba'], `inventario/red/${redId}`, {
      nombre: `Red ${MARCA}`,
      forti: { nombre: `Forti ${MARCA}` },
      actualizadoEn,
    });
    expect(guardado.status).toBe(409);
    expect(code(guardado)).toBe('registro_eliminado');
  });
});

describe('editing a proyecto and its servicios by HTTP', () => {
  let proyectoId = 0;
  let appId = 0;
  let apiId = 0;

  it('creates a proyecto, an API and an aplicación that consumes it', async () => {
    const proyecto = await post(tokens['dba'], 'inventario/proyecto', {
      nombre: `Proyecto ${MARCA}`,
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
    const aplicacion = await post(tokens['dba'], 'inventario/aplicacion', {
      nombre: `App ${MARCA}`,
      proyectoId,
      consume: [apiId],
      activo: true,
    });
    expect(aplicacion.status).toBe(201);
    appId = idOf(aplicacion);
  });

  it('gives the form of the proyecto, the aplicación and the API, each with what it has; the programador is refused', async () => {
    expect((await leer('proyecto', proyectoId)).valores).toMatchObject({
      nombre: `Proyecto ${MARCA}`,
      dependencia: { valor: `Dependencia ${MARCA}` },
      area: null,
    });
    expect((await leer('aplicacion', appId)).valores).toMatchObject({
      nombre: `App ${MARCA}`,
      proyectoId: { id: proyectoId },
      consume: [{ id: apiId, valor: `API ${MARCA} · Proyecto ${MARCA}` }],
      consulta: [],
    });
    expect((await leer('api', apiId)).valores).toHaveProperty('versionApi', null);
    // An aplicación is not an API
    expect((await get(tokens['dba'], `inventario/api/${appId}/edicion`)).status).toBe(404);
    expect(
      (await get(tokens['programador'], `inventario/aplicacion/${appId}/edicion`)).status,
    ).toBe(403);
  });

  it('saves the proyecto with a new area that is added to the catalog in the same save', async () => {
    const { actualizadoEn } = await leer('proyecto', proyectoId);
    const answer = await put(tokens['dba'], `inventario/proyecto/${proyectoId}`, {
      nombre: `Proyecto ${MARCA}`,
      dependencia: { nombre: `Dependencia ${MARCA}` },
      area: { nombre: `Área ${MARCA}` },
      descripcion: 'Con descripción',
      actualizadoEn,
    });
    expect(answer.status).toBe(200);
    expect((await leer('proyecto', proyectoId)).valores).toMatchObject({
      area: { valor: `Área ${MARCA}` },
      descripcion: 'Con descripción',
    });
  });

  it('saves the aplicación: its fields, and the relations that it no longer has are gone', async () => {
    const { actualizadoEn } = await leer('aplicacion', appId);
    const answer = await put(tokens['dba'], `inventario/aplicacion/${appId}`, {
      nombre: `App ${MARCA}`,
      proyectoId,
      hostFqdn: 'app.ejemplo.test',
      actualizadoEn,
    });
    expect(answer.status).toBe(200);
    expect((await leer('aplicacion', appId)).valores).toMatchObject({
      hostFqdn: 'app.ejemplo.test',
      consume: [],
    });
    const filas = await consulta<{ n: string }>(
      'SELECT count(*)::text AS n FROM servicio_relacion WHERE origen_id = $1',
      [appId],
    );
    expect(filas[0]!.n).toBe('0');
  });

  it('refuses to move a servicio to another proyecto, and a relation to a base de datos in «consume»', async () => {
    const { actualizadoEn } = await leer('aplicacion', appId);
    const otro = await put(tokens['dba'], `inventario/aplicacion/${appId}`, {
      nombre: `App ${MARCA}`,
      proyectoId: 2_000_000_000,
      actualizadoEn,
    });
    expect(otro.status).toBe(400);
    expect(fields(otro)).toHaveProperty('proyectoId');
    const consigo = await put(tokens['dba'], `inventario/aplicacion/${appId}`, {
      nombre: `App ${MARCA}`,
      proyectoId,
      consume: [appId],
      actualizadoEn,
    });
    expect(consigo.status).toBe(400);
    expect(fields(consigo)).toEqual({
      consume: 'Un servicio no puede relacionarse consigo mismo.',
    });
  });

  it('two saves of the same aplicación at the same time: one wins and the other is refused', async () => {
    const { actualizadoEn } = await leer('aplicacion', appId);
    const guardar = (hostFqdn: string) =>
      put(tokens['admin'], `inventario/aplicacion/${appId}`, {
        nombre: `App ${MARCA}`,
        proyectoId,
        hostFqdn,
        actualizadoEn,
      });
    const respuestas = await Promise.all([
      guardar('uno.ejemplo.test'),
      guardar('dos.ejemplo.test'),
    ]);
    expect(respuestas.map((x) => x.status).sort()).toEqual([200, 409]);
  });

  it('the history of the servicio and of its extension shows one save with one change id', async () => {
    const { actualizadoEn } = await leer('api', apiId);
    expect(
      (
        await put(tokens['dba'], `inventario/api/${apiId}`, {
          nombre: `API ${MARCA}`,
          proyectoId,
          versionApi: 'v9',
          notas: 'Una nota',
          actualizadoEn,
        })
      ).status,
    ).toBe(200);
    const filas = await consulta<{ tabla: string; campo: string; cambio_id: string }>(
      `SELECT tabla, campo, cambio_id::text FROM historial_cambios
        WHERE registro_id = $1 AND tabla IN ('servicio', 'api') AND accion = 'editar' ORDER BY id`,
      [apiId],
    );
    expect(filas.map((f) => `${f.tabla}.${f.campo}`).sort()).toEqual([
      'api.version_api',
      'servicio.notas',
    ]);
    expect(new Set(filas.map((f) => f.cambio_id)).size).toBe(1);
  });
});

describe('editing a base de datos with its respaldos by HTTP', () => {
  let proyectoId = 0;
  let bdId = 0;

  const guardar = async (
    token: string,
    respaldos: object[],
    extra: object = {},
    momento?: string,
  ) => {
    const { actualizadoEn } = await leer('base_datos', bdId);
    return put(token, `inventario/base_datos/${bdId}`, {
      nombre: `BD ${MARCA}`,
      proyectoId,
      respaldos,
      actualizadoEn: momento ?? actualizadoEn,
      ...extra,
    });
  };
  const respaldos = async () =>
    (await leer('base_datos', bdId)).valores['respaldos'] as {
      id: number;
      nombre: string | null;
    }[];

  it('creates a proyecto and a base de datos with two respaldos', async () => {
    const proyecto = await post(tokens['dba'], 'inventario/proyecto', {
      nombre: `Proyecto BD ${MARCA}`,
      dependencia: { nombre: `Dependencia BD ${MARCA}` },
      activo: true,
    });
    proyectoId = idOf(proyecto);
    const bd = await post(tokens['dba'], 'inventario/base_datos', {
      nombre: `BD ${MARCA}`,
      proyectoId,
      motor: 'PostgreSQL',
      respaldos: [{ nombre: 'Diario' }, { nombre: 'Semanal' }],
      activo: true,
    });
    expect(bd.status).toBe(201);
    bdId = idOf(bd);
  });

  it('gives the form with its respaldos; the programador is refused', async () => {
    const lectura = await leer('base_datos', bdId);
    expect(lectura.valores).toMatchObject({ nombre: `BD ${MARCA}`, motor: 'PostgreSQL' });
    expect((await respaldos()).map((x) => x.nombre)).toEqual(['Diario', 'Semanal']);
    expect((await get(tokens['programador'], `inventario/base_datos/${bdId}/edicion`)).status).toBe(
      403,
    );
    expect((await get(tokens['dba'], `inventario/aplicacion/${bdId}/edicion`)).status).toBe(404);
  });

  it('saves: one respaldo changes, one goes away and one is new; the detail shows the new list', async () => {
    const [diario] = await respaldos();
    const answer = await guardar(tokens['dba'], [
      { id: diario!.id, nombre: 'Diario', frecuencia: 'Cada noche' },
      { nombre: 'Mensual' },
    ]);
    expect(answer.status).toBe(200);
    expect((await respaldos()).map((x) => x.nombre)).toEqual(['Diario', 'Mensual']);
    const detalle = await get(tokens['dba'], `inventario/base_datos/${bdId}`);
    expect(
      (detalle.json as { respaldos: { nombre: string }[] }).respaldos.map((x) => x.nombre).sort(),
    ).toEqual(['Diario', 'Mensual']);
    // The row of the respaldo that went away is still there, eliminated
    const filas = await consulta<{ nombre: string; eliminado: boolean }>(
      'SELECT nombre, eliminado_en IS NOT NULL AS eliminado FROM respaldo_base_datos WHERE base_datos_id = $1 ORDER BY id',
      [bdId],
    );
    expect(filas).toEqual([
      { nombre: 'Diario', eliminado: false },
      { nombre: 'Semanal', eliminado: true },
      { nombre: 'Mensual', eliminado: false },
    ]);
  });

  it('refuses a respaldo that is not of this base under its row, and a form that is older', async () => {
    const mala = await guardar(tokens['dba'], [{ id: 2_000_000_000, nombre: 'Ajeno' }]);
    expect(mala.status).toBe(400);
    expect(fields(mala)).toEqual({ 'respaldos.0': 'Ese respaldo no es de esta base de datos.' });
    const vieja = await guardar(tokens['dba'], [], {}, '2020-01-01T00:00:00.000Z');
    expect(vieja.status).toBe(409);
    expect(code(vieja)).toBe('version_desactualizada');
    expect((await respaldos()).length).toBe(2);
  });

  it('two saves at the same time with the same form: one wins and the other is refused', async () => {
    const { actualizadoEn } = await leer('base_datos', bdId);
    const uno = (nombre: string) =>
      put(tokens['admin'], `inventario/base_datos/${bdId}`, {
        nombre: `BD ${MARCA}`,
        proyectoId,
        respaldos: [{ nombre }],
        actualizadoEn,
      });
    const respuestas = await Promise.all([uno('Primero'), uno('Segundo')]);
    expect(respuestas.map((x) => x.status).sort()).toEqual([200, 409]);
    expect(await respaldos()).toHaveLength(1);
  });
});
