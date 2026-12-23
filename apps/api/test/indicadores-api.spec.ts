// Who may see the indicators (HU-37): real HTTP requests and the real roles of PostgreSQL. It reads only.
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SESSION_COOKIE } from '../src/auth/auth.constants.js';
import { makeUser, startApp, TEST_PASSWORD, type TestUser } from './utils/auth-app.ts';
import { closeDatabase, database } from './utils/transaction.ts';

let app: INestApplication;
let base: string;
const users: Record<string, TestUser> = {};
const cookies: Record<string, string> = {};

beforeAll(async () => {
  for (const [key, rol] of [
    ['admin', 'administrador'],
    ['dba', 'trabajador'],
    ['programador', 'programador'],
  ] as const) {
    users[key] = await makeUser(`ind.${key}`, rol, { withPassword: true });
  }
  ({ app, base } = await startApp());
  for (const [key, user] of Object.entries(users)) {
    const response = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ usuario: user.usuario, contrasena: TEST_PASSWORD }),
    });
    expect(response.status).toBe(200);
    cookies[key] = response.headers.getSetCookie()[0]!.split(';')[0]!;
    expect(cookies[key]!.startsWith(`${SESSION_COOKIE}=`)).toBe(true);
  }
});

afterAll(async () => {
  await app?.close();
  await database.run({ rol: 'rol_login' }, (tx) =>
    tx.sesion.deleteMany({ where: { usuario_id: { in: Object.values(users).map((u) => u.id) } } }),
  );
  await closeDatabase();
});

const get = (key?: string) =>
  fetch(`${base}/api/inventario/indicadores`, {
    headers: key ? { cookie: cookies[key]! } : {},
  });

describe('GET /api/inventario/indicadores', () => {
  it('asks for a session', async () => {
    expect((await get()).status).toBe(401);
  });

  it('refuses the programador, without data', async () => {
    const response = await get('programador');
    expect(response.status).toBe(403);
    expect(await response.json()).not.toHaveProperty('totalAplicaciones');
  });

  it.each(['dba', 'admin'])('answers to %s', async (key) => {
    const response = await get(key);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      totalAplicaciones: expect.any(Number),
      porDespliegue: expect.any(Array),
      porCriticidad: expect.any(Array),
    });
  });
});
