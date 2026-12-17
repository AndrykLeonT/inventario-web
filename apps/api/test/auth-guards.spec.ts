// The guards of HT-04.3 with a real Nest application, real HTTP requests and the real database: the
// AuthModule is the one of the application (its global guards included); only the routes are a probe.
// The users and sessions are committed (utils/committed.ts), because each request uses its own connection,
// and are removed at the end.
import { createHash } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Rol } from '@inventario/shared';
import { SESSION_COOKIE, SESSION_IDLE_MS } from '../src/auth/auth.constants.js';
import { SessionService } from '../src/auth/session.service.js';
import { makeUser as createUser, startApp } from './utils/auth-app.ts';
import { removeCommitted } from './utils/committed.ts';
import { closeDatabase, database } from './utils/transaction.ts';

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
const sessions = new SessionService(database);

let app: INestApplication;
let base: string;
const tokens: Record<string, string> = {};
const ids: Record<string, number> = {};

async function makeUser(key: string, rol: Rol, debeCambiarContrasena = false): Promise<void> {
  const user = await createUser(key, rol, { debeCambiarContrasena });
  ids[key] = user.id;
  tokens[key] = await sessions.create(user.id);
}

beforeAll(async () => {
  await makeUser('programador', 'programador');
  await makeUser('trabajador', 'trabajador');
  await makeUser('administrador', 'administrador');
  await makeUser('pendiente', 'trabajador', true);
  await makeUser('caducada', 'administrador');
  await makeUser('desactivada', 'administrador');

  ({ app, base } = await startApp());
});

afterAll(async () => {
  await app?.close();
  // Sessions go first: they reference the users that removeCommitted deletes.
  await Promise.all(Object.values(tokens).map((token) => sessions.destroy(token)));
  await removeCommitted().finally(closeDatabase);
});

async function get(path: string, token?: string) {
  const response = await fetch(`${base}/api/probe/${path}`, {
    headers: token ? { cookie: `${SESSION_COOKIE}=${token}` } : {},
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

describe('AuthGuard: who is asking', () => {
  it('a route with no decorator is closed without a session', async () => {
    const { status, body } = await get('any');
    expect(status).toBe(401);
    expect(body).toMatchObject({ code: 'unauthorized' });
  });

  it.each([
    ['a token that is not one', 'esto-no-es-un-token'],
    ['an unknown token', 'A'.repeat(43)],
  ])('%s is a 401', async (_name, token) => {
    expect((await get('any', token)).status).toBe(401);
  });

  it('a valid session passes, and the user reaches the controller', async () => {
    const { status, body } = await get('any', tokens.programador);
    expect(status).toBe(200);
    expect(body).toEqual({ usuarioId: ids.programador });
  });

  it('every request renews the 60 minutes', async () => {
    await database.run({ rol: 'rol_login' }, (tx) =>
      tx.sesion.update({
        where: { id: sha256(tokens.trabajador) },
        data: { expira_en: new Date(Date.now() + 60_000) },
      }),
    );
    expect((await get('any', tokens.trabajador)).status).toBe(200);
    const sesion = await database.run({ rol: 'rol_login' }, (tx) =>
      tx.sesion.findUniqueOrThrow({ where: { id: sha256(tokens.trabajador) } }),
    );
    expect(sesion.expira_en.getTime()).toBeGreaterThan(Date.now() + SESSION_IDLE_MS - 10_000);
  });

  it('an expired session is a 401', async () => {
    await database.run({ rol: 'rol_login' }, (tx) =>
      tx.sesion.update({
        where: { id: sha256(tokens.caducada) },
        data: { expira_en: new Date(Date.now() - 1_000) },
      }),
    );
    expect((await get('any', tokens.caducada)).status).toBe(401);
  });

  it('a user deactivated after logging in is a 401', async () => {
    expect((await get('any', tokens.desactivada)).status).toBe(200);
    await database.run(ADMIN, (tx) =>
      tx.usuario.update({
        where: { id: ids.desactivada },
        data: { activo: false },
        select: { id: true },
      }),
    );
    expect((await get('any', tokens.desactivada)).status).toBe(401);
  });

  it('a @Public() route answers without a session', async () => {
    expect(await get('public')).toEqual({ status: 200, body: { ok: true } });
  });
});

describe('RolesGuard: what the user may do', () => {
  it('@Roles("administrador"): only the administrador passes', async () => {
    expect((await get('admin', tokens.administrador)).status).toBe(200);
    for (const key of ['programador', 'trabajador']) {
      const { status, body } = await get('admin', tokens[key]);
      expect(status).toBe(403);
      expect(body).toMatchObject({ code: 'forbidden' });
      expect(JSON.stringify(body)).not.toMatch(/administrador/); // it does not say what was needed
    }
  });

  it('@Roles with two roles lets in both and rejects the third', async () => {
    expect((await get('staff', tokens.trabajador)).status).toBe(200);
    expect((await get('staff', tokens.administrador)).status).toBe(200);
    expect((await get('staff', tokens.programador)).status).toBe(403);
  });

  it('without a session a route with roles answers 401, not 403', async () => {
    expect((await get('admin')).status).toBe(401);
  });
});

describe('the initial or temporary password', () => {
  it('blocks every route with 403 password_change_required', async () => {
    for (const path of ['any', 'staff', 'context']) {
      const { status, body } = await get(path, tokens.pendiente);
      expect(status).toBe(403);
      expect(body).toMatchObject({
        code: 'password_change_required',
        message: 'Debes cambiar tu contraseña antes de continuar.',
      });
    }
  });

  it('lets through what is marked @AllowPasswordChange()', async () => {
    expect((await get('pending', tokens.pendiente)).status).toBe(200);
  });

  it('GET /auth/me says who it is, and that the password must change', async () => {
    const response = await fetch(`${base}/api/auth/me`, {
      headers: { cookie: `${SESSION_COOKIE}=${tokens.pendiente}` },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      id: ids.pendiente,
      nombreCompleto: 'Prueba pendiente',
      rol: 'trabajador',
      debeCambiarContrasena: true,
    });
    expect((await fetch(`${base}/api/auth/me`)).status).toBe(401);
  });
});

describe('contextOf: the context of the transaction', () => {
  it.each([
    ['programador', 'rol_programador'],
    ['trabajador', 'rol_dba'],
    ['administrador', 'rol_administrador'],
  ])('the %s signs with %s and with its own id', async (key, rol) => {
    const { body } = await get('context', tokens[key]);
    expect(body).toEqual({ rol, usuarioId: ids[key], accion: 'crear' });
  });
});
