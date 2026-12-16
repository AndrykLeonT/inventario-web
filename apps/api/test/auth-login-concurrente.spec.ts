// The lock of the login with REAL concurrent transactions (HT-04.2): wrong passwords that arrive together
// must all be counted and the account must end locked, which only the row locks of PostgreSQL guarantee.
// auth-login.spec.ts proves the rules one request after another; the data here is committed
// (utils/committed.ts) and removed at the end.
import { UnauthorizedException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOGIN_MAX_ATTEMPTS } from '../src/auth/auth.constants.js';
import { AuthService } from '../src/auth/auth.service.js';
import { PasswordService } from '../src/auth/password.service.js';
import { SessionService } from '../src/auth/session.service.js';
import { beginCommitted, removeCommitted, trackCommitted } from './utils/committed.ts';
import { closeDatabase, database } from './utils/transaction.ts';

const PASSWORD = 'Clave-segura-123';
const passwords = new PasswordService();
const auth = new AuthService(database, passwords, new SessionService(database));
let usuarioId: number;

beforeAll(async () => {
  await beginCommitted();
  const hash = await passwords.hash(PASSWORD);
  const user = await database.run({ rol: 'rol_administrador', usuarioId: 1 }, (tx) =>
    tx.usuario.create({
      data: {
        nombre_completo: 'Prueba concurrente',
        usuario: 'prueba.concurrente',
        contrasena_hash: hash,
        rol: 'trabajador',
      },
      select: { id: true },
    }),
  );
  usuarioId = user.id;
  trackCommitted({ usuarioIds: [usuarioId] });
});

afterAll(async () => {
  await removeCommitted().finally(closeDatabase);
});

describe('AuthService.login with concurrent failures', () => {
  it('counts every failure, locks the account once, and the right password no longer opens it', async () => {
    const attempts = 8;
    const results = await Promise.allSettled(
      Array.from({ length: attempts }, () => auth.login('prueba.concurrente', 'mal')),
    );
    expect(
      results.every((r) => r.status === 'rejected' && r.reason instanceof UnauthorizedException),
    ).toBe(true);

    const row = await database.run({ rol: 'rol_login' }, (tx) =>
      tx.usuario.findUniqueOrThrow({
        where: { id: usuarioId },
        select: { intentos_fallidos: true, bloqueado_hasta: true },
      }),
    );
    // None was lost: the count reached the limit (those that came after the lock may not have counted).
    expect(row.intentos_fallidos).toBeGreaterThanOrEqual(LOGIN_MAX_ATTEMPTS);
    expect(row.intentos_fallidos).toBeLessThanOrEqual(attempts);
    expect(row.bloqueado_hasta).not.toBeNull();

    await expect(auth.login('prueba.concurrente', PASSWORD)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
