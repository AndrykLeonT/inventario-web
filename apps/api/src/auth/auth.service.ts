import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { TransactionService } from '../prisma/transaction.service.js';
import type { RolUsuario } from '../prisma/transaction-context.js';
import { LOGIN_LOCK_MINUTES, LOGIN_MAX_ATTEMPTS } from './auth.constants.js';
import { PasswordService } from './password.service.js';
import { SessionService } from './session.service.js';

/** What the web learns about who just logged in. Never the hash, the attempts or the lock. */
export interface LoginResult {
  token: string;
  usuario: {
    id: number;
    nombreCompleto: string;
    rol: RolUsuario;
    debeCambiarContrasena: boolean;
  };
}

/** One message for every way of failing, the locked account included (HU-01): it says nothing about who exists. */
export const LOGIN_FAILED_MESSAGE =
  'Usuario o contraseña incorrectos, o cuenta bloqueada temporalmente.';

// Login (HT-04.2). Everything goes through `rol_login` (D-97), which is why the user signs the update of
// their own row (`usuarioId`): the audit trigger of `usuario` requires someone to sign every write.
//
// Two transactions with the argon2 check between them: the check takes tens of milliseconds and must not
// hold a connection of the pool. The counter and the lock are changed by single UPDATEs, so two requests
// at the same time cannot skip the 5th attempt or unlock each other.
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  /** Hash of nothing: lets a missing, deactivated or locked user cost the same time as a real check. */
  private dummyHash?: Promise<string>;

  constructor(
    private readonly transaction: TransactionService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
  ) {}

  /** Opens a session or throws 401 with the one generic message. */
  async login(usuario: string, contrasena: string): Promise<LoginResult> {
    const user = await this.transaction.run({ rol: 'rol_login' }, (tx) =>
      // `lower()` matches the unique index uq_usuario_usuario.
      tx.usuario.findFirst({
        where: { usuario: { equals: usuario, mode: 'insensitive' } },
        select: {
          id: true,
          nombre_completo: true,
          rol: true,
          contrasena_hash: true,
          activo: true,
          bloqueado_hasta: true,
          debe_cambiar_contrasena: true,
        },
      }),
    );

    const locked = user?.bloqueado_hasta != null && user.bloqueado_hasta > new Date();
    if (!user || !user.activo || locked) {
      // The password is checked anyway, against nothing, so these cases do not answer faster.
      await this.passwords.verify(await this.getDummyHash(), contrasena);
      this.logger.warn('Login rejected', {
        event: 'login_rejected',
        reason: !user ? 'unknown_user' : !user.activo ? 'inactive' : 'locked',
        usuarioId: user?.id,
      });
      throw new UnauthorizedException(LOGIN_FAILED_MESSAGE);
    }

    if (!(await this.passwords.verify(user.contrasena_hash, contrasena))) {
      const locks = await this.recordFailure(user.id);
      this.logger.warn('Login failed', {
        event: locks ? 'login_locked' : 'login_failed',
        usuarioId: user.id,
      });
      throw new UnauthorizedException(LOGIN_FAILED_MESSAGE);
    }

    if (!(await this.recordSuccess(user.id))) {
      // It got locked between the read and now (other requests failed in parallel).
      this.logger.warn('Login rejected', {
        event: 'login_rejected',
        reason: 'locked',
        usuarioId: user.id,
      });
      throw new UnauthorizedException(LOGIN_FAILED_MESSAGE);
    }

    const token = await this.sessions.create(user.id);
    return {
      token,
      usuario: {
        id: user.id,
        nombreCompleto: user.nombre_completo,
        rol: user.rol,
        debeCambiarContrasena: user.debe_cambiar_contrasena,
      },
    };
  }

  /** Logs out. The cookie is the caller's business (the controller). */
  logout(token: string | undefined): Promise<void> {
    return this.sessions.destroy(token);
  }

  /**
   * Counts a failed password. At LOGIN_MAX_ATTEMPTS the account is locked for LOGIN_LOCK_MINUTES.
   * A lock that already ended starts the count again at 1; a lock still in force is left as it is.
   * Returns true if this failure is the one that set the lock.
   *
   * Three conditional UPDATEs in one transaction, each deciding in its own WHERE: two failures at the same
   * time queue on the row lock and the second sees the first one's result, so no attempt is lost and the
   * lock is set once. Dates are always JavaScript's (as in SessionService): the database's `now()` and the
   * `Date` of the adapter do not agree on a session time zone other than UTC, so they are never compared.
   */
  async recordFailure(usuarioId: number): Promise<boolean> {
    const now = new Date();
    const lockUntil = new Date(now.getTime() + LOGIN_LOCK_MINUTES * 60_000);
    return this.transaction.run({ rol: 'rol_login', usuarioId }, async (tx) => {
      // 1. A lock that ended: the count starts again.
      await tx.usuario.updateMany({
        where: { id: usuarioId, bloqueado_hasta: { lte: now } },
        data: { intentos_fallidos: 0, bloqueado_hasta: null },
      });
      // 2. Not locked: one more attempt.
      await tx.usuario.updateMany({
        where: { id: usuarioId, bloqueado_hasta: null },
        data: { intentos_fallidos: { increment: 1 } },
      });
      // 3. Enough attempts and not locked yet: lock.
      const { count } = await tx.usuario.updateMany({
        where: {
          id: usuarioId,
          bloqueado_hasta: null,
          intentos_fallidos: { gte: LOGIN_MAX_ATTEMPTS },
        },
        data: { bloqueado_hasta: lockUntil },
      });
      return count > 0;
    });
  }

  /**
   * A correct password: the count starts again and the last access is noted. Refuses (false) if the account
   * is locked at this moment, so a password guessed on the 6th try of a parallel attack opens nothing.
   */
  private async recordSuccess(usuarioId: number): Promise<boolean> {
    const now = new Date();
    const { count } = await this.transaction.run({ rol: 'rol_login', usuarioId }, (tx) =>
      tx.usuario.updateMany({
        where: {
          id: usuarioId,
          OR: [{ bloqueado_hasta: null }, { bloqueado_hasta: { lte: now } }],
        },
        data: { intentos_fallidos: 0, bloqueado_hasta: null, ultimo_acceso_en: now },
      }),
    );
    return count > 0;
  }

  /**
   * A password that was checked and was right outside of the login (the current password in Mi cuenta): the
   * count of failures starts again. Unlike a login it does not touch the last access.
   */
  async clearFailures(usuarioId: number): Promise<void> {
    await this.transaction.run({ rol: 'rol_login', usuarioId }, (tx) =>
      tx.usuario.updateMany({
        where: { id: usuarioId },
        data: { intentos_fallidos: 0, bloqueado_hasta: null },
      }),
    );
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= this.passwords.hash('contrasena-que-nadie-tiene');
    return this.dummyHash;
  }
}
