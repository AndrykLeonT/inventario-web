// Sugerencias y parecido (HT-07, D-110) from the outside: real HTTP requests, the real database and the real roles of
// PostgreSQL. What depends on the data (order, accents, similar names) is in sugerencias-datos.spec.ts; here the
// routes: who may ask for what, what is accepted as input and that nothing ends in a 500.
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SESSION_COOKIE } from '../src/auth/auth.constants.js';
import {
  ENTIDADES_SUGERENCIA,
  MENSAJE_SUGERENCIAS_SIN_ACCESO,
  SUGERENCIA_LIMITE,
  entidadDisponiblePara,
} from '@inventario/shared';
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
    users[key] = await makeUser(`sg.${key}`, rol, { withPassword: true });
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

const get = (token: string | undefined, path: string) =>
  send(path, token ? { headers: { cookie: `${SESSION_COOKIE}=${token}` } } : {});
const suggest = (token: string | undefined, query: string) => get(token, `sugerencias?${query}`);
const similar = (token: string | undefined, query: string) =>
  get(token, `sugerencias/parecido?${query}`);
const list = (answer: Answer) => answer.json as { id: number | null; valor: string }[];
const message = (answer: Answer) => (answer.json as { message: string }).message;

describe('who can enter', () => {
  it('asks for a session', async () => {
    expect((await suggest(undefined, 'entidad=criticidad&q=a')).status).toBe(401);
    expect((await similar(undefined, 'entidad=criticidad&q=a')).status).toBe(401);
  });

  it.each(['admin', 'dba', 'programador'])('%s: the routes answer', async (key) => {
    const entidad = key === 'programador' ? 'dependencia' : 'criticidad';
    expect((await suggest(tokens[key], `entidad=${entidad}&q=a`)).status).toBe(200);
    expect((await similar(tokens[key], `entidad=${entidad}&q=a`)).status).toBe(200);
  });
});

describe('what each role may ask for', () => {
  it('the DBA and the administrador can ask for every entity', async () => {
    for (const key of ['dba', 'admin']) {
      for (const entidad of ENTIDADES_SUGERENCIA) {
        const query =
          entidad === 'area' ? `entidad=${entidad}&q=a&dependencia_id=1` : `entidad=${entidad}&q=a`;
        expect((await suggest(tokens[key], query)).status, `${key} ${entidad}`).toBe(200);
      }
    }
  });

  it('the programador is refused the rest, in Spanish and without data', async () => {
    for (const entidad of ENTIDADES_SUGERENCIA) {
      if (entidadDisponiblePara('programador', entidad)) continue;
      for (const route of [suggest, similar]) {
        const answer = await route(tokens.programador, `entidad=${entidad}&q=a`);
        expect(answer.status, entidad).toBe(403);
        expect(message(answer)).toBe(MENSAJE_SUGERENCIAS_SIN_ACCESO);
      }
    }
  });

  it('the programador gets only id and valor of the projects and the free texts', async () => {
    for (const entidad of ['proyecto', 'lenguaje_framework', 'motor']) {
      const answer = await suggest(tokens.programador, `entidad=${entidad}&q=a`);
      expect(answer.status, entidad).toBe(200);
      for (const item of list(answer)) expect(Object.keys(item).sort()).toEqual(['id', 'valor']);
    }
  });
});

describe('the answer', () => {
  it('suggests the catalog values without caring for case or accents', async () => {
    const answer = await suggest(tokens.dba, 'entidad=criticidad&q=CRITICA');
    expect(answer.status).toBe(200);
    expect(list(answer).map((item) => item.valor)).toContain('Crítica (Tier 1)');
  });

  it('marks every catalog value with activo and returns at most the limit', async () => {
    const answer = await suggest(tokens.dba, 'entidad=criticidad&q=tier&limite=2');
    const items = list(answer) as { activo?: boolean }[];
    expect(items).toHaveLength(2);
    for (const item of items) expect(item.activo).toBe(true);
  });

  it('caps the limit instead of failing', async () => {
    const answer = await suggest(tokens.dba, 'entidad=criticidad&q=a&limite=20');
    expect(answer.status).toBe(200);
    expect(list(answer).length).toBeLessThanOrEqual(SUGERENCIA_LIMITE.maximo);
    const above = await suggest(tokens.dba, 'entidad=criticidad&q=a&limite=500');
    expect(above.status).toBe(200);
    expect(list(above).length).toBeLessThanOrEqual(SUGERENCIA_LIMITE.maximo);
  });

  it('answers the warning with the same shape every time', async () => {
    const answer = await similar(tokens.dba, 'entidad=criticidad&q=Crítica (Tier 1)');
    expect(answer.json).toEqual({
      exacto: { id: expect.any(Number), valor: 'Crítica (Tier 1)', activo: true },
      similares: [],
    });
    expect((await similar(tokens.dba, 'entidad=criticidad&q=zzzz-no-existe')).json).toEqual({
      exacto: null,
      similares: [],
    });
  });
});

describe('what is accepted as input', () => {
  const bad: [string, string][] = [
    ['an unknown entity', 'entidad=usuario&q=a'],
    ['no entity', 'q=a'],
    [
      'a SQL injection as entity',
      `entidad=${encodeURIComponent('criticidad; DROP TABLE usuario')}&q=a`,
    ],
    ['an entity of the prototype', 'entidad=__proto__&q=a'],
    ['text of more than 100 characters', `entidad=criticidad&q=${'a'.repeat(101)}`],
    ['a control character', 'entidad=criticidad&q=a%00b'],
    ['a limit with letters', 'entidad=criticidad&q=a&limite=abc'],
    ['a negative limit', 'entidad=criticidad&q=a&limite=-1'],
    ['a limit of zero', 'entidad=criticidad&q=a&limite=0'],
    ['a decimal limit', 'entidad=criticidad&q=a&limite=1.5'],
    ['an area without dependencia', 'entidad=area&q=a'],
    ['an invalid dependencia', 'entidad=area&q=a&dependencia_id=x'],
    ['text given twice', 'entidad=criticidad&q=a&q=b'],
    ['an array as entity', 'entidad[]=criticidad&q=a'],
  ];

  it.each(bad)('rejects %s with a 400 in Spanish', async (_name, query) => {
    for (const route of [suggest, similar]) {
      const answer = await route(tokens.dba, query);
      expect(answer.status, query).toBe(400);
      expect(message(answer)).toMatch(/[a-záéíóú]/i);
      expect(message(answer)).not.toMatch(/unexpected|undefined|invalid input/i);
    }
  });

  it.each(["a'b", 'a"b', 'a%b', 'a_b', 'a\\b', '%', '_', '\\', "'; DROP TABLE usuario; --"])(
    'treats %j as ordinary text',
    async (text) => {
      const q = encodeURIComponent(text);
      for (const key of ['dba', 'programador']) {
        const entidad = key === 'dba' ? 'criticidad' : 'dependencia';
        expect((await suggest(tokens[key], `entidad=${entidad}&q=${q}`)).status).toBe(200);
        expect((await similar(tokens[key], `entidad=${entidad}&q=${q}`)).status).toBe(200);
      }
    },
  );

  it('with an empty text, gives the first values up to the default limit, and no warning', async () => {
    const answer = await suggest(tokens.dba, 'entidad=criticidad&q=');
    expect(answer.status).toBe(200);
    expect(list(answer).length).toBeLessThanOrEqual(SUGERENCIA_LIMITE.porOmision);
    expect((await similar(tokens.dba, 'entidad=criticidad&q=')).json).toEqual({
      exacto: null,
      similares: [],
    });
  });

  it('does not take an object as text: the query reader leaves it as another key, and q stays empty', async () => {
    const answer = await suggest(tokens.dba, 'entidad=criticidad&q[x]=a');
    expect(answer.status).toBe(200);
    expect(list(answer).length).toBeLessThanOrEqual(SUGERENCIA_LIMITE.porOmision);
  });

  it('does not accept writes on these routes', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const answer = await send('sugerencias?entidad=criticidad&q=a', {
        method,
        headers: { ...JSON_HEADERS, cookie: `${SESSION_COOKIE}=${tokens.admin}` },
        body: method === 'DELETE' ? undefined : '{}',
      });
      expect([404, 405], method).toContain(answer.status);
    }
  });
});
