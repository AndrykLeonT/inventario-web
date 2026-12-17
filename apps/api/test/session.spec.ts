// Sessions in the server (HT-04.1), against the real database through TransactionService and the role
// `rol_login`, exactly as the application will use them. Every test ends in ROLLBACK (transactionOver).
import { createHash } from 'node:crypto';
import type { TransactionService } from '../src/prisma/transaction.service.js';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { SESSION_CLEANUP_INTERVAL_MS, SESSION_IDLE_MS } from '../src/auth/auth.constants.js';
import { SessionService } from '../src/auth/session.service.js';
import { actAs, closeDatabase, inRollback, transactionOver, type Tx } from './utils/transaction.ts';

afterAll(closeDatabase);
afterEach(() => vi.useRealTimers());

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

/** Runs `fn` with a SessionService over a transaction that is rolled back; `tx` is for preparing and looking. */
function withSessions<T>(fn: (sessions: SessionService, tx: Tx) => Promise<T>): Promise<T> {
  return inRollback(ADMIN, (tx) => fn(new SessionService(transactionOver(tx)), tx));
}

/** Looks at a session. Only rol_login has rights on `sesion` (db/03): not even the administrator can read it. */
async function sesionOf(tx: Tx, token: string) {
  await actAs(tx, 'rol_login');
  return tx.sesion.findUnique({ where: { id: sha256(token) } });
}

describe('SessionService', () => {
  it('create: returns a token and stores only its hash', async () => {
    await withSessions(async (sessions, tx) => {
      const token = await sessions.create(1);
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      await actAs(tx, 'rol_login');
      expect(await tx.sesion.findUnique({ where: { id: token } })).toBeNull(); // not stored as is
      const sesion = await tx.sesion.findUnique({ where: { id: sha256(token) } });
      expect(sesion?.usuario_id).toBe(1);
      const left = sesion!.expira_en.getTime() - Date.now();
      expect(left).toBeGreaterThan(SESSION_IDLE_MS - 5_000);
      expect(left).toBeLessThanOrEqual(SESSION_IDLE_MS);
    });
  });

  it('every session has its own token', async () => {
    await withSessions(async (sessions) => {
      const [a, b] = [await sessions.create(1), await sessions.create(1)];
      expect(a).not.toBe(b);
    });
  });

  it('validate: gives the user, the role and whether the password must change', async () => {
    await withSessions(async (sessions) => {
      const token = await sessions.create(1);
      expect(await sessions.validate(token)).toEqual({
        usuarioId: 1,
        nombreCompleto: expect.any(String),
        rol: 'administrador',
        debeCambiarContrasena: expect.any(Boolean),
      });
    });
  });

  it('validate: every use renews the 60 minutes from now', async () => {
    await withSessions(async (sessions, tx) => {
      const token = await sessions.create(1);
      // The session is 50 minutes into its life: 10 minutes left.
      await actAs(tx, 'rol_login');
      const almost = new Date(Date.now() + 10 * 60_000);
      await tx.sesion.update({ where: { id: sha256(token) }, data: { expira_en: almost } });

      expect(await sessions.validate(token)).not.toBeNull();
      const renewed = await sesionOf(tx, token);
      expect(renewed!.expira_en.getTime()).toBeGreaterThan(Date.now() + SESSION_IDLE_MS - 5_000);
      expect(renewed!.ultima_actividad_en.getTime()).toBeGreaterThan(Date.now() - 5_000);
    });
  });

  it('validate: an expired session is not valid, and is not revived by asking', async () => {
    await withSessions(async (sessions, tx) => {
      const token = await sessions.create(1);
      await actAs(tx, 'rol_login');
      const past = new Date(Date.now() - 1_000);
      await tx.sesion.update({ where: { id: sha256(token) }, data: { expira_en: past } });

      expect(await sessions.validate(token)).toBeNull();
      expect((await sesionOf(tx, token))!.expira_en).toEqual(past);
    });
  });

  it('validate: a session of a deactivated user is not valid', async () => {
    await withSessions(async (sessions, tx) => {
      const { id } = await tx.usuario.create({
        data: {
          nombre_completo: 'Persona desactivada',
          usuario: 'desactivada-ht041',
          contrasena_hash: 'x',
          rol: 'programador',
        },
        select: { id: true },
      });
      const token = await sessions.create(id);
      expect(await sessions.validate(token)).not.toBeNull();

      await actAs(tx, 'rol_administrador', 1);
      await tx.usuario.update({ where: { id }, data: { activo: false }, select: { id: true } });
      expect(await sessions.validate(token)).toBeNull();
    });
  });

  it.each([undefined, '', 'corto', 'x'.repeat(43), 'a'.repeat(44), `${'a'.repeat(42)}!`])(
    'validate: %j is not a valid token',
    async (token) => {
      await withSessions(async (sessions) => {
        expect(await sessions.validate(token)).toBeNull();
      });
    },
  );

  it('validate: the hash is not a token (knowing the database is not enough)', async () => {
    await withSessions(async (sessions) => {
      const token = await sessions.create(1);
      expect(await sessions.validate(sha256(token))).toBeNull();
    });
  });

  it('destroy: closes the session; closing it again, or an unknown one, is not an error', async () => {
    await withSessions(async (sessions) => {
      const token = await sessions.create(1);
      await sessions.destroy(token);
      expect(await sessions.validate(token)).toBeNull();
      await expect(sessions.destroy(token)).resolves.toBeUndefined();
      await expect(sessions.destroy(undefined)).resolves.toBeUndefined();
      await expect(sessions.destroy('no-es-un-token')).resolves.toBeUndefined();
    });
  });

  it('deleteExpired: removes only the expired ones', async () => {
    await withSessions(async (sessions, tx) => {
      const alive = await sessions.create(1);
      const expired = await sessions.create(1);
      await actAs(tx, 'rol_login');
      await tx.sesion.update({
        where: { id: sha256(expired) },
        data: { expira_en: new Date(Date.now() - 1_000) },
      });

      expect(await sessions.deleteExpired()).toBe(1);
      expect(await sesionOf(tx, expired)).toBeNull();
      expect(await sesionOf(tx, alive)).not.toBeNull();
    });
  });

  it('works with rol_login only: that is the role the database sees', async () => {
    const roles: string[] = [];
    await inRollback(ADMIN, async (tx) => {
      const over = transactionOver(tx);
      const spy = {
        run: (context, fn) => {
          roles.push(context.rol);
          return over.run(context, fn);
        },
      } as TransactionService;
      const sessions = new SessionService(spy);
      const token = await sessions.create(1);
      await sessions.validate(token);
      await sessions.destroy(token);
      await sessions.deleteExpired();
    });
    expect(roles).toEqual(['rol_login', 'rol_login', 'rol_login', 'rol_login']);
  });
});

describe('periodic cleanup', () => {
  const fakeTransaction = (run: () => Promise<unknown>) =>
    ({ run }) as unknown as TransactionService;

  it('deletes every 10 minutes, and stops when the module is destroyed', async () => {
    vi.useFakeTimers();
    const run = vi.fn(async () => ({ count: 0 }));
    const sessions = new SessionService(fakeTransaction(run));
    sessions.onModuleInit();

    await vi.advanceTimersByTimeAsync(SESSION_CLEANUP_INTERVAL_MS - 1);
    expect(run).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(SESSION_CLEANUP_INTERVAL_MS);
    expect(run).toHaveBeenCalledTimes(2);

    sessions.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(SESSION_CLEANUP_INTERVAL_MS * 3);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('a failed cleanup is logged and the next one still runs', async () => {
    vi.useFakeTimers();
    const logged = vi
      .spyOn((await import('@nestjs/common')).Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const run = vi
      .fn()
      .mockRejectedValueOnce(new Error('database down'))
      .mockResolvedValue({ count: 0 });
    const sessions = new SessionService(fakeTransaction(run));
    sessions.onModuleInit();

    await vi.advanceTimersByTimeAsync(SESSION_CLEANUP_INTERVAL_MS);
    expect(logged).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(SESSION_CLEANUP_INTERVAL_MS);
    expect(run).toHaveBeenCalledTimes(2);
    sessions.onModuleDestroy();
    logged.mockRestore();
  });
});
