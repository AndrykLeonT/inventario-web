// Login and logout (HT-04.2) against the real database through TransactionService and `rol_login`.
// Every test ends in ROLLBACK (transactionOver); the spec makes its own users and never touches the others.
import { UnauthorizedException } from '@nestjs/common';
import { afterAll, describe, expect, it } from 'vitest';
import {
  LOGIN_LOCK_MINUTES,
  LOGIN_MAX_ATTEMPTS,
  SESSION_COOKIE,
} from '../src/auth/auth.constants.js';
import { AuthController } from '../src/auth/auth.controller.js';
import { LoginThrottle } from '../src/security/login-throttle.js';
import { AuthService, LOGIN_FAILED_MESSAGE } from '../src/auth/auth.service.js';
import { parseLoginDto } from '../src/auth/login.dto.js';
import { PasswordService } from '../src/auth/password.service.js';
import { SessionService } from '../src/auth/session.service.js';
import { toApiError } from '../src/errors/to-api-error.js';
import { actAs, closeDatabase, inRollback, transactionOver, type Tx } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;
const PASSWORD = 'Clave-segura-123';
const passwords = new PasswordService();
let hash: string | undefined;

async function withAuth<T>(
  fn: (auth: AuthService, tx: Tx, ids: { active: number; inactive: number }) => Promise<T>,
): Promise<T> {
  hash ??= await passwords.hash(PASSWORD);
  return inRollback(ADMIN, async (tx) => {
    const active = await tx.usuario.create({
      data: {
        nombre_completo: 'Persona de prueba',
        usuario: 'Prueba.Login',
        contrasena_hash: hash!,
        rol: 'trabajador',
      },
      select: { id: true },
    });
    const inactive = await tx.usuario.create({
      data: {
        nombre_completo: 'Persona inactiva',
        usuario: 'prueba.inactivo',
        contrasena_hash: hash!,
        rol: 'programador',
        activo: false,
      },
      select: { id: true },
    });
    const database = transactionOver(tx);
    const auth = new AuthService(database, passwords, new SessionService(database));
    return fn(auth, tx, { active: active.id, inactive: inactive.id });
  });
}

/** The row of a user as only rol_login can read it (not even the administrator reads attempts or lock). */
async function rowOf(tx: Tx, id: number) {
  await actAs(tx, 'rol_login');
  return tx.usuario.findUniqueOrThrow({
    where: { id },
    select: { intentos_fallidos: true, bloqueado_hasta: true, ultimo_acceso_en: true },
  });
}

async function failMessage(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(UnauthorizedException);
  const { body } = toApiError(error);
  expect(body.statusCode).toBe(401);
  return body.message;
}

describe('AuthService.login', () => {
  it('with the right credentials opens a session and gives who the user is, never the hash', async () => {
    await withAuth(async (auth, tx, ids) => {
      const result = await auth.login('prueba.login', PASSWORD); // the user is not case-sensitive
      expect(result.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(result.usuario).toEqual({
        id: ids.active,
        nombreCompleto: 'Persona de prueba',
        rol: 'trabajador',
        debeCambiarContrasena: true,
      });
      expect(JSON.stringify(result)).not.toContain('argon2');
      const row = await rowOf(tx, ids.active);
      expect(row.ultimo_acceso_en).not.toBeNull();
      const sessions = new SessionService(transactionOver(tx));
      expect((await sessions.validate(result.token))?.usuarioId).toBe(ids.active);
    });
  });

  it('wrong password, unknown user and deactivated user get the very same message', async () => {
    await withAuth(async (auth) => {
      const wrong = await failMessage(auth.login('Prueba.Login', 'otra-clave'));
      const unknown = await failMessage(auth.login('no.existe', PASSWORD));
      const inactive = await failMessage(auth.login('prueba.inactivo', PASSWORD));
      expect(wrong).toBe(LOGIN_FAILED_MESSAGE);
      expect(unknown).toBe(LOGIN_FAILED_MESSAGE);
      expect(inactive).toBe(LOGIN_FAILED_MESSAGE);
    });
  });

  it('a wrong password counts one attempt; the right one starts the count again', async () => {
    await withAuth(async (auth, tx, ids) => {
      await failMessage(auth.login('prueba.login', 'mal'));
      await failMessage(auth.login('prueba.login', 'mal'));
      expect((await rowOf(tx, ids.active)).intentos_fallidos).toBe(2);
      await auth.login('prueba.login', PASSWORD);
      const row = await rowOf(tx, ids.active);
      expect(row.intentos_fallidos).toBe(0);
      expect(row.bloqueado_hasta).toBeNull();
    });
  });

  it('the 5th failure locks for 15 minutes, and then not even the right password gets in', async () => {
    await withAuth(async (auth, tx, ids) => {
      for (let i = 1; i < LOGIN_MAX_ATTEMPTS; i++) {
        await failMessage(auth.login('prueba.login', 'mal'));
        expect((await rowOf(tx, ids.active)).bloqueado_hasta).toBeNull();
      }
      await failMessage(auth.login('prueba.login', 'mal')); // the 5th
      const row = await rowOf(tx, ids.active);
      expect(row.intentos_fallidos).toBe(LOGIN_MAX_ATTEMPTS);
      const left = row.bloqueado_hasta!.getTime() - Date.now();
      expect(left).toBeGreaterThan((LOGIN_LOCK_MINUTES - 1) * 60_000);
      expect(left).toBeLessThanOrEqual(LOGIN_LOCK_MINUTES * 60_000);

      // Locked: the right password gets the same message, and the lock is not extended.
      expect(await failMessage(auth.login('prueba.login', PASSWORD))).toBe(LOGIN_FAILED_MESSAGE);
      await failMessage(auth.login('prueba.login', 'mal'));
      expect((await rowOf(tx, ids.active)).bloqueado_hasta).toEqual(row.bloqueado_hasta);
    });
  });

  it('after the 15 minutes the right password gets in; a wrong one starts the count at 1', async () => {
    await withAuth(async (auth, tx, ids) => {
      const past = new Date(Date.now() - 1_000);
      await actAs(tx, 'rol_login', ids.active);
      await tx.usuario.update({
        where: { id: ids.active },
        data: { intentos_fallidos: 5, bloqueado_hasta: past },
      });

      await failMessage(auth.login('prueba.login', 'mal'));
      const row = await rowOf(tx, ids.active);
      expect(row.intentos_fallidos).toBe(1);
      expect(row.bloqueado_hasta).toBeNull();

      await actAs(tx, 'rol_login', ids.active);
      await tx.usuario.update({
        where: { id: ids.active },
        data: { intentos_fallidos: 5, bloqueado_hasta: past },
      });
      await auth.login('prueba.login', PASSWORD);
      expect((await rowOf(tx, ids.active)).intentos_fallidos).toBe(0);
    });
  });
});

describe('AuthService.logout', () => {
  it('closes the session; closing it twice, or one that never existed, is not an error', async () => {
    await withAuth(async (auth, tx) => {
      const { token } = await auth.login('prueba.login', PASSWORD);
      const sessions = new SessionService(transactionOver(tx));
      expect(await sessions.validate(token)).not.toBeNull();
      await auth.logout(token);
      expect(await sessions.validate(token)).toBeNull();
      await auth.logout(token);
      await auth.logout(undefined);
    });
  });
});

describe('AuthController', () => {
  const fakeResponse = () => {
    const calls: { set: [string, string, Record<string, unknown>][]; cleared: string[] } = {
      set: [],
      cleared: [],
    };
    return {
      calls,
      response: {
        cookie: (name: string, value: string, options: Record<string, unknown>) =>
          void calls.set.push([name, value, options]),
        clearCookie: (name: string) => void calls.cleared.push(name),
      },
    };
  };

  it('login sets the cookie __Host-sid (httpOnly, secure) and returns the user without the token', async () => {
    await withAuth(async (auth) => {
      const { calls, response } = fakeResponse();
      const controller = new AuthController(auth, new LoginThrottle());
      const body = await controller.login(
        { usuario: 'prueba.login', contrasena: PASSWORD },
        { ip: '127.0.0.1' } as never,
        response as never,
      );
      expect(body).toMatchObject({ rol: 'trabajador', nombreCompleto: 'Persona de prueba' });
      expect(JSON.stringify(body)).not.toContain('token');
      expect(calls.set).toHaveLength(1);
      const [name, value, options] = calls.set[0];
      expect(name).toBe(SESSION_COOKIE);
      expect(value).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(options).toMatchObject({ httpOnly: true, secure: true, path: '/' });
    });
  });

  it('a failed login sets no cookie', async () => {
    await withAuth(async (auth) => {
      const { calls, response } = fakeResponse();
      await failMessage(
        new AuthController(auth, new LoginThrottle()).login(
          { usuario: 'prueba.login', contrasena: 'mal' },
          { ip: '127.0.0.1' } as never,
          response as never,
        ),
      );
      expect(calls.set).toHaveLength(0);
    });
  });

  it('logout deletes the session of the cookie and clears it', async () => {
    await withAuth(async (auth, tx) => {
      const { token } = await auth.login('prueba.login', PASSWORD);
      const { calls, response } = fakeResponse();
      const request = { headers: { cookie: `otra=1; ${SESSION_COOKIE}=${token}` } };
      await new AuthController(auth, new LoginThrottle()).logout(
        request as never,
        response as never,
      );
      expect(calls.cleared).toEqual([SESSION_COOKIE]);
      expect(await new SessionService(transactionOver(tx)).validate(token)).toBeNull();
    });
  });
});

describe('parseLoginDto', () => {
  it('accepts a user and a password, trimming the user only', () => {
    expect(parseLoginDto({ usuario: '  ana ', contrasena: ' x ' })).toEqual({
      usuario: 'ana',
      contrasena: ' x ',
    });
  });

  it.each([
    undefined,
    {},
    { usuario: 'ana' },
    { usuario: '', contrasena: 'x' },
    { usuario: '   ', contrasena: 'x' },
    { usuario: 'ana', contrasena: '' },
    { usuario: 5, contrasena: 'x' },
    { usuario: 'ana', contrasena: { $ne: 1 } },
    { usuario: 'a'.repeat(51), contrasena: 'x' },
    { usuario: 'ana', contrasena: 'x'.repeat(201) },
  ])('rejects %j with a 400 in Spanish', (body) => {
    try {
      parseLoginDto(body);
      expect.unreachable();
    } catch (error) {
      const { body: api } = toApiError(error);
      expect(api.statusCode).toBe(400);
      expect(api.message).toBe('Escribe tu usuario y tu contraseña.');
    }
  });
});
