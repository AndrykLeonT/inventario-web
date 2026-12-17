// Mi cuenta (HU-04) from the outside: real HTTP requests, the real database and the real roles of PostgreSQL.
// The users are committed (utils/committed.ts) because each request uses its own connection.
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOGIN_MAX_ATTEMPTS, SESSION_COOKIE } from '../src/auth/auth.constants.js';
import { makeUser, startApp, TEST_PASSWORD, type TestUser } from './utils/auth-app.ts';
import { removeCommitted } from './utils/committed.ts';
import { closeDatabase, database } from './utils/transaction.ts';

let app: INestApplication;
let base: string;
const users: Record<string, TestUser> = {};
const NEW_PASSWORD = 'Otra-clave-segura-456';

beforeAll(async () => {
  const withPassword = { withPassword: true };
  users.programador = await makeUser('c.programador', 'programador', withPassword);
  users.trabajador = await makeUser('c.trabajador', 'trabajador', withPassword);
  users.administrador = await makeUser('c.administrador', 'administrador', withPassword);
  users.pendiente = await makeUser('c.pendiente', 'trabajador', {
    ...withPassword,
    debeCambiarContrasena: true,
  });
  for (const key of ['bloqueo', 'sesiones', 'mismo', 'reglas', 'nombre', 'ajeno', 'historial']) {
    users[key] = await makeUser(`c.${key}`, 'trabajador', withPassword);
  }
  users.otro = await makeUser('c.otro', 'programador', withPassword);
  // The tests of the name of user get their own users: the ones above had their password changed by other tests.
  for (const rol of ['programador', 'trabajador', 'administrador'] as const) {
    users[`u.${rol}`] = await makeUser(`u.${rol}`, rol, withPassword);
  }
  users['u.ajeno'] = await makeUser('u.ajeno', 'trabajador', withPassword);
  users['u.historial'] = await makeUser('u.historial', 'trabajador', withPassword);
  users['u.nombre'] = await makeUser('u.nombre', 'trabajador', withPassword);
  ({ app, base } = await startApp());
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
  json: Record<string, unknown> | undefined;
  setCookie: string[];
}

async function send(path: string, init: RequestInit = {}): Promise<Answer> {
  const response = await fetch(`${base}/api/${path}`, init);
  const text = await response.text();
  return {
    status: response.status,
    json: text ? (JSON.parse(text) as Record<string, unknown>) : undefined,
    setCookie: response.headers.getSetCookie(),
  };
}

const JSON_HEADERS = { 'content-type': 'application/json' };
const login = (usuario: string, contrasena: string) =>
  send('auth/login', {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ usuario, contrasena }),
  });

async function openSession(user: TestUser, contrasena = TEST_PASSWORD): Promise<string> {
  const answer = await login(user.usuario, contrasena);
  expect(answer.status).toBe(200);
  const match = new RegExp(`^${SESSION_COOKIE}=([A-Za-z0-9_-]{43});`).exec(
    answer.setCookie[0] ?? '',
  );
  return match![1]!;
}

const call = (method: string, path: string, token: string, body?: unknown) =>
  send(path, {
    method,
    headers: { ...JSON_HEADERS, cookie: `${SESSION_COOKIE}=${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const changePassword = (token: string, actual: string, nueva: string) =>
  call('PUT', 'cuenta/contrasena', token, { actual, nueva });

const rowOf = (id: number) =>
  database.run({ rol: 'rol_login' }, (tx) =>
    tx.usuario.findUniqueOrThrow({
      where: { id },
      select: {
        usuario: true,
        intentos_fallidos: true,
        bloqueado_hasta: true,
        debe_cambiar_contrasena: true,
      },
    }),
  );

describe('GET /api/cuenta', () => {
  it.each(['programador', 'trabajador', 'administrador'] as const)(
    'the %s sees their own data, and nothing else',
    async (key) => {
      const token = await openSession(users[key]!);
      const answer = await call('GET', 'cuenta', token);
      expect(answer.status).toBe(200);
      expect(answer.json).toEqual({
        nombreCompleto: `Prueba c.${key}`,
        usuario: users[key]!.usuario,
        rol: key,
      });
    },
  );

  it('needs a session', async () => {
    expect((await send('cuenta')).status).toBe(401);
  });
});

describe('PUT /api/cuenta/contrasena', () => {
  it.each(['programador', 'trabajador', 'administrador'] as const)(
    'the %s changes their own password with their own role of the database; the old one stops working',
    async (key) => {
      const token = await openSession(users[key]!);
      const answer = await changePassword(token, TEST_PASSWORD, NEW_PASSWORD);
      expect(answer.status).toBe(204);
      expect((await login(users[key]!.usuario, TEST_PASSWORD)).status).toBe(401);
      expect((await login(users[key]!.usuario, NEW_PASSWORD)).status).toBe(200);
      // The session that changed it is still valid.
      expect((await call('GET', 'cuenta', token)).status).toBe(200);
    },
  );

  it('a wrong current password is refused, says which field, and counts as a failed attempt', async () => {
    const token = await openSession(users.mismo!);
    const answer = await changePassword(token, 'Mala-clave-123', NEW_PASSWORD);
    expect(answer.status).toBe(400);
    expect(answer.json).toMatchObject({
      code: 'invalid_request',
      fields: { actual: 'La contraseña actual no es correcta.' },
    });
    expect((await rowOf(users.mismo!.id)).intentos_fallidos).toBe(1);
    expect((await login(users.mismo!.usuario, TEST_PASSWORD)).status).toBe(200); // still the old one
  });

  it('a right current password starts the count again', async () => {
    const token = await openSession(users.reglas!);
    await changePassword(token, 'Mala-clave-123', NEW_PASSWORD);
    expect((await rowOf(users.reglas!.id)).intentos_fallidos).toBe(1);
    // Same as the current one: refused, but the current one was right, so the failures are cleared.
    expect((await changePassword(token, TEST_PASSWORD, TEST_PASSWORD)).status).toBe(400);
    expect((await rowOf(users.reglas!.id)).intentos_fallidos).toBe(0);
  });

  it('the new one cannot be the same as the current one', async () => {
    const token = await openSession(users.mismo!);
    const answer = await changePassword(token, TEST_PASSWORD, TEST_PASSWORD);
    expect(answer.status).toBe(400);
    expect(answer.json).toMatchObject({
      fields: { nueva: 'La nueva contraseña debe ser distinta de la actual.' },
    });
  });

  it('guessing the current password locks the account after 5 attempts, and then nothing is tried', async () => {
    const token = await openSession(users.bloqueo!);
    for (let attempt = 1; attempt <= LOGIN_MAX_ATTEMPTS; attempt += 1) {
      expect((await changePassword(token, `Mala-clave-${attempt}0`, NEW_PASSWORD)).status).toBe(
        400,
      );
    }
    expect((await rowOf(users.bloqueo!.id)).bloqueado_hasta).not.toBeNull();
    // Locked: not even the right password is tried, and the login is closed as well.
    const locked = await changePassword(token, TEST_PASSWORD, NEW_PASSWORD);
    expect(locked.status).toBe(403);
    expect(locked.json?.message).toContain('bloqueada temporalmente');
    expect((await login(users.bloqueo!.usuario, TEST_PASSWORD)).status).toBe(401);
  });

  it('refuses a new password that does not meet the requirements, with the message of the field', async () => {
    const token = await openSession(users.reglas!);
    const cases: [string, string][] = [
      ['corta1', 'al menos 10 caracteres'],
      ['sinnumeroalguno', 'al menos un número'],
      ['12345678901', 'al menos una letra'],
      ['a1'.repeat(101), 'más de 200 caracteres'],
    ];
    for (const [nueva, text] of cases) {
      const answer = await changePassword(token, TEST_PASSWORD, nueva);
      expect(answer.status, nueva).toBe(400);
      expect((answer.json?.fields as Record<string, string>).nueva).toContain(text);
    }
    expect((await rowOf(users.reglas!.id)).intentos_fallidos).toBe(0); // the format fails before the current is tried
  });

  it('refuses a body without the data', async () => {
    const token = await openSession(users.reglas!);
    for (const body of [undefined, {}, { actual: 1, nueva: 2 }, { actual: '', nueva: '' }]) {
      const answer = await call('PUT', 'cuenta/contrasena', token, body);
      expect(answer.status).toBe(400);
      expect(answer.json?.code).toBe('invalid_request');
    }
  });

  it('closes the other sessions of the user and keeps the current one', async () => {
    const mine = await openSession(users.sesiones!);
    const other = await openSession(users.sesiones!);
    expect((await call('GET', 'cuenta', other)).status).toBe(200);

    expect((await changePassword(mine, TEST_PASSWORD, NEW_PASSWORD)).status).toBe(204);

    expect((await call('GET', 'cuenta', mine)).status).toBe(200);
    expect((await call('GET', 'cuenta', other)).status).toBe(401);
  });

  it('does not touch the sessions of other people', async () => {
    const mine = await openSession(users.ajeno!);
    const theirs = await openSession(users.otro!);
    expect((await changePassword(mine, TEST_PASSWORD, NEW_PASSWORD)).status).toBe(204);
    expect((await call('GET', 'cuenta', theirs)).status).toBe(200);
  });

  it('an initial or temporary password: it can be changed, it ends the state, and the rest opens', async () => {
    const token = await openSession(users.pendiente!);
    // Before: everything else is closed (HU-04), but reading and changing the password work.
    expect((await call('GET', 'cuenta', token)).status).toBe(200);
    const blocked = await call('PUT', 'cuenta/usuario', token, { usuario: 'quiero.otro' });
    expect(blocked.status).toBe(403);
    expect(blocked.json?.code).toBe('password_change_required');

    expect((await changePassword(token, TEST_PASSWORD, NEW_PASSWORD)).status).toBe(204);
    expect((await rowOf(users.pendiente!.id)).debe_cambiar_contrasena).toBe(false);
    expect((await call('GET', 'auth/me', token)).json).toMatchObject({
      debeCambiarContrasena: false,
    });
  });

  it('the password never reaches the history of changes', async () => {
    const token = await openSession(users.historial!);
    await changePassword(token, TEST_PASSWORD, NEW_PASSWORD);
    const rows = await database.run(
      { rol: 'rol_administrador', usuarioId: 1 },
      (tx) =>
        tx.$queryRaw<
          {
            campo: string;
            valor_anterior: string | null;
            valor_nuevo: string | null;
            usuario_id: number;
          }[]
        >`
        SELECT campo, valor_anterior, valor_nuevo, usuario_id FROM historial_cambios
         WHERE tabla = 'usuario' AND registro_id = ${users.historial!.id}`,
    );
    const text = JSON.stringify(rows);
    expect(text).not.toMatch(/argon2|contrasena_hash/);
    expect(text).not.toContain(NEW_PASSWORD);
  });

  it('needs a session', async () => {
    expect(
      (await send('cuenta/contrasena', { method: 'PUT', headers: JSON_HEADERS, body: '{}' }))
        .status,
    ).toBe(401);
  });
});

describe('PUT /api/cuenta/usuario', () => {
  it.each(['programador', 'trabajador', 'administrador'] as const)(
    'the %s changes their own name of user, and logs in with the new one',
    async (key) => {
      const token = await openSession(users[`u.${key}`]!);
      const nuevo = `${users[`u.${key}`]!.usuario}.nuevo`;
      const answer = await call('PUT', 'cuenta/usuario', token, { usuario: `  ${nuevo}  ` });
      expect(answer.status).toBe(200);
      expect(answer.json).toEqual({ usuario: nuevo });
      expect((await call('GET', 'cuenta', token)).json).toMatchObject({ usuario: nuevo });
      expect((await login(users[`u.${key}`]!.usuario, TEST_PASSWORD)).status).toBe(401);
      expect((await login(nuevo, TEST_PASSWORD)).status).toBe(200);
    },
  );

  it('it must stay unique, without regard to case, and the message goes with the field', async () => {
    const token = await openSession(users['u.nombre']!);
    for (const taken of [users.otro!.usuario, users.otro!.usuario.toUpperCase()]) {
      const answer = await call('PUT', 'cuenta/usuario', token, { usuario: taken });
      expect(answer.status).toBe(409);
      expect(answer.json).toMatchObject({
        code: 'valor_unico_vigente',
        fields: { usuario: 'Ese nombre de usuario ya está en uso.' },
      });
    }
    expect((await rowOf(users['u.nombre']!.id)).usuario).toBe(users['u.nombre']!.usuario); // nothing changed
  });

  it('may change only the case of the own name', async () => {
    const token = await openSession(users['u.nombre']!);
    const upper = users['u.nombre']!.usuario.toUpperCase();
    expect((await call('PUT', 'cuenta/usuario', token, { usuario: upper })).status).toBe(200);
    expect((await rowOf(users['u.nombre']!.id)).usuario).toBe(upper);
  });

  it('refuses a name that does not fit the format', async () => {
    const token = await openSession(users['u.nombre']!);
    for (const usuario of ['', '  ', 'ab', 'con espacio', 'añadido', 'x'.repeat(51), 7, null]) {
      const answer = await call('PUT', 'cuenta/usuario', token, { usuario });
      expect(answer.status, String(usuario)).toBe(400);
      expect(answer.json?.fields).toHaveProperty('usuario');
    }
  });

  it('only changes the own account: there is no id to send, and an extra one is ignored', async () => {
    const token = await openSession(users['u.ajeno']!);
    const before = (await rowOf(users.otro!.id)).usuario;
    const answer = await call('PUT', 'cuenta/usuario', token, {
      usuario: 'solo.el.mio',
      id: users.otro!.id,
    });
    expect(answer.status).toBe(200);
    expect((await rowOf(users.otro!.id)).usuario).toBe(before);
    expect((await rowOf(users['u.ajeno']!.id)).usuario).toBe('solo.el.mio');
  });

  it('is signed in the history by the person, who changed what', async () => {
    const token = await openSession(users['u.historial']!);
    await call('PUT', 'cuenta/usuario', token, { usuario: 'historial.nuevo' });
    const rows = await database.run(
      { rol: 'rol_administrador', usuarioId: 1 },
      (tx) =>
        tx.$queryRaw<{ valor_anterior: string; valor_nuevo: string; usuario_id: number }[]>`
        SELECT valor_anterior, valor_nuevo, usuario_id FROM historial_cambios
         WHERE tabla = 'usuario' AND registro_id = ${users['u.historial']!.id} AND campo = 'usuario'`,
    );
    expect(rows.at(-1)).toMatchObject({
      valor_nuevo: 'historial.nuevo',
      usuario_id: users['u.historial']!.id,
    });
  });
});
