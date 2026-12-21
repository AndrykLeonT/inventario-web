// El listado genérico (HU-16.1) from the outside: real HTTP requests, the real database and the real roles of
// PostgreSQL. What depends on the data is in listado.spec.ts; here the route: who may call it, what is accepted as
// input and that nothing ends in a 500. It reads only, so it does not commit anything.
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ENTIDADES_LISTADO, LISTADO_OPCIONES, TAMANOS_PAGINA } from '@inventario/shared';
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
    users[key] = await makeUser(`ls.${key}`, rol, { withPassword: true });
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

const fields = (answer: Answer) => (answer.json as { fields?: Record<string, string> }).fields;
const code = (answer: Answer) => (answer.json as { code: string }).code;

describe('who can enter', () => {
  it('asks for a session', async () => {
    for (const entidad of ENTIDADES_LISTADO) {
      expect((await get(undefined, `listados/${entidad}`)).status, entidad).toBe(401);
    }
  });

  it('refuses the programador on every listing, without data', async () => {
    for (const entidad of ENTIDADES_LISTADO) {
      const answer = await get(tokens.programador, `listados/${entidad}`);
      expect(answer.status, entidad).toBe(403);
      expect(code(answer)).toBe('forbidden');
      expect(answer.json).not.toHaveProperty('filas');
    }
  });

  it.each(['dba', 'admin'])(
    '%s: the five listings answer with the shape of the contract',
    async (key) => {
      for (const entidad of ENTIDADES_LISTADO) {
        const answer = await get(tokens[key], `listados/${entidad}`);
        expect(answer.status, entidad).toBe(200);
        expect(answer.json).toMatchObject({
          filas: expect.any(Array),
          total: expect.any(Number),
          pagina: 1,
          tamano: 12,
          truncado: false,
        });
      }
    },
  );
});

describe('what is accepted as input', () => {
  const dba = (path: string) => get(tokens.dba, path);

  it('a listing that does not exist is a 404', async () => {
    expect((await dba('listados/usuario')).status).toBe(404);
    expect((await dba('listados/solicitud')).status).toBe(404);
    expect((await dba('listados/ip%3B%20DROP%20TABLE%20ip')).status).toBe(404);
  });

  it('accepts every option of every entity', async () => {
    for (const entidad of ENTIDADES_LISTADO) {
      const { orden, filtros } = LISTADO_OPCIONES[entidad];
      for (const columna of orden) {
        const answer = await dba(`listados/${entidad}?orden=${columna}&dir=desc`);
        expect(answer.status, `${entidad} ${columna}`).toBe(200);
      }
      for (const filtro of filtros) {
        expect((await dba(`listados/${entidad}?${filtro}=1`)).status, `${entidad} ${filtro}`).toBe(
          200,
        );
      }
      for (const tamano of [...TAMANOS_PAGINA, 'todos']) {
        expect((await dba(`listados/${entidad}?tamano=${tamano}&pagina=2`)).status).toBe(200);
      }
      if (entidad === 'ip') {
        for (const disponibilidad of ['asignada', 'libre']) {
          expect((await dba(`listados/ip?disponibilidad=${disponibilidad}`)).status).toBe(200);
        }
      }
      const all = await dba(
        `listados/${entidad}?buscar=%20Ca%C3%B1%C3%B3n%20&estado=activo&eliminados=incluir`,
      );
      expect(all.status, entidad).toBe(200);
    }
  });

  it('names the parameter that is not valid, in Spanish, with a 400', async () => {
    const cases: [string, string][] = [
      ['listados/ip?estado=roto', 'estado'],
      ['listados/ip?eliminados=quizas', 'eliminados'],
      ['listados/ip?orden=contrasena', 'orden'],
      ['listados/ip?orden=nombre;DROP', 'orden'],
      ['listados/ip?dir=arriba', 'dir'],
      ['listados/ip?pagina=0', 'pagina'],
      ['listados/ip?pagina=-1', 'pagina'],
      ['listados/ip?pagina=abc', 'pagina'],
      ['listados/ip?pagina=99999999999', 'pagina'],
      ['listados/ip?tamano=13', 'tamano'],
      ['listados/ip?tamano=1000000', 'tamano'],
      ['listados/ip?vlan_id=abc', 'vlan_id'],
      ['listados/ip?vlan_id=0', 'vlan_id'],
      ['listados/ip?vlan_id=99999999999', 'vlan_id'],
      [`listados/ip?buscar=${'a'.repeat(201)}`, 'buscar'],
      // a filter that belongs to another entity, and a parameter that does not exist
      ['listados/ip?disponibilidad=quizas', 'disponibilidad'],
      ['listados/ip?pendientes=0', 'pendientes'],
      ['listados/ip?pendientes=true', 'pendientes'],
      ['listados/red?pendientes=si', 'pendientes'],
      ['listados/red?disponibilidad=libre', 'disponibilidad'],
      ['listados/servidor_virtual?disponibilidad=libre', 'disponibilidad'],
      ['listados/ip?red_id=1', 'red_id'],
      ['listados/host_fisico?forti_id=1', 'forti_id'],
      ['listados/ip?es_admin=1', 'es_admin'],
      // twice the same parameter is not one value
      ['listados/ip?buscar=a&buscar=b', 'buscar'],
      ['listados/ip?pagina=1&pagina=2', 'pagina'],
    ];
    for (const [path, field] of cases) {
      const answer = await dba(path);
      expect(answer.status, path).toBe(400);
      expect(code(answer), path).toBe('invalid_request');
      expect(Object.keys(fields(answer) ?? {}), path).toEqual([field]);
    }
  });

  it('treats an empty parameter as not given', async () => {
    const answer = await dba(
      'listados/ip?buscar=&estado=&eliminados=&orden=&dir=&pagina=&tamano=&vlan_id=',
    );
    expect(answer.status).toBe(200);
  });

  it('does not end in a 500 with strange texts', async () => {
    for (const text of [
      "'",
      '%',
      '%00',
      '\\',
      '"',
      '%27%20OR%201%3D1%20--',
      '%F0%9F%98%80',
      '%0A',
      '{}',
      '[]',
    ]) {
      const answer = await dba(`listados/red?buscar=${text}`);
      expect(answer.status, text).toBeLessThan(500);
    }
  });
});
