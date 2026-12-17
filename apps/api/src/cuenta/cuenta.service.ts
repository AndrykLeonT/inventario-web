import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { AuthService } from '../auth/auth.service.js';
import { contextOf } from '../auth/current-user.js';
import { PasswordService } from '../auth/password.service.js';
import { SessionService, type SessionUser } from '../auth/session.service.js';
import { FieldsException } from '../errors/fields.exception.js';
import { readDatabaseError } from '../prisma/database-error.js';
import { TransactionService } from '../prisma/transaction.service.js';

/** What Mi cuenta shows. Never the hash, the attempts or the lock. */
export interface CuentaView {
  nombreCompleto: string;
  usuario: string;
  rol: SessionUser['rol'];
}

const WRONG_CURRENT = 'La contraseña actual no es correcta.';
const LOCKED =
  'Tu cuenta está bloqueada temporalmente por intentos fallidos. Inténtalo de nuevo más tarde.';
const SAME_PASSWORD = 'La nueva contraseña debe ser distinta de la actual.';
const USERNAME_TAKEN = 'Ese nombre de usuario ya está en uso.';

// Mi cuenta (HU-04, D-104). Every role may change only its own row, and none of them may read `contrasena_hash`
// (D-97): the current password is checked with `rol_login`, which can, and the change is written with the role of
// the person (RLS limits it to their own row). The id always comes from the session, never from the request.
@Injectable()
export class CuentaService {
  private readonly logger = new Logger(CuentaService.name);

  constructor(
    private readonly transaction: TransactionService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly auth: AuthService,
  ) {}

  /** Own data. Read with `rol_login`: the programador's role cannot read its own `usuario` or `rol` columns. */
  async get(user: SessionUser): Promise<CuentaView> {
    const row = await this.transaction.run({ rol: 'rol_login' }, (tx) =>
      tx.usuario.findUniqueOrThrow({
        where: { id: user.usuarioId },
        select: { nombre_completo: true, usuario: true, rol: true },
      }),
    );
    return { nombreCompleto: row.nombre_completo, usuario: row.usuario, rol: row.rol };
  }

  /**
   * Changes the password. A wrong current password counts as a failed attempt of the login (5 lock the account
   * for 15 minutes): a stolen session must not be a way to guess the password without limit. On success every
   * other session of the user is closed.
   */
  async changePassword(
    user: SessionUser,
    sessionToken: string | undefined,
    actual: string,
    nueva: string,
  ): Promise<void> {
    const row = await this.transaction.run({ rol: 'rol_login' }, (tx) =>
      tx.usuario.findUniqueOrThrow({
        where: { id: user.usuarioId },
        select: { contrasena_hash: true, bloqueado_hasta: true },
      }),
    );
    if (row.bloqueado_hasta && row.bloqueado_hasta > new Date())
      throw new ForbiddenException(LOCKED);

    if (!(await this.passwords.verify(row.contrasena_hash, actual))) {
      const locks = await this.auth.recordFailure(user.usuarioId);
      this.logger.warn('Password change rejected', {
        event: locks ? 'password_change_locked' : 'password_change_failed',
        usuarioId: user.usuarioId,
      });
      throw new FieldsException(400, 'invalid_request', WRONG_CURRENT, { actual: WRONG_CURRENT });
    }
    await this.auth.clearFailures(user.usuarioId);

    if (nueva === actual) {
      throw new FieldsException(400, 'invalid_request', SAME_PASSWORD, { nueva: SAME_PASSWORD });
    }

    const hash = await this.passwords.hash(nueva);
    const { count } = await this.transaction.run(contextOf(user), (tx) =>
      tx.usuario.updateMany({
        where: { id: user.usuarioId },
        data: { contrasena_hash: hash, debe_cambiar_contrasena: false },
      }),
    );
    if (count !== 1) throw new Error('The password of the session user was not updated.');

    const closed = await this.sessions.destroyOthers(user.usuarioId, sessionToken);
    this.logger.log('Password changed', {
      event: 'password_changed',
      usuarioId: user.usuarioId,
      sessionsClosed: closed,
    });
  }

  /** Changes the name of user; it stays unique without regard to case (`uq_usuario_usuario`). */
  async changeUsername(user: SessionUser, usuario: string): Promise<{ usuario: string }> {
    try {
      const { count } = await this.transaction.run(contextOf(user), (tx) =>
        tx.usuario.updateMany({ where: { id: user.usuarioId }, data: { usuario } }),
      );
      if (count !== 1) throw new Error('The name of user of the session user was not updated.');
    } catch (error) {
      const { code, constraint } = readDatabaseError(error);
      if (code === '23505' && constraint === 'uq_usuario_usuario') {
        throw new FieldsException(409, 'valor_unico_vigente', USERNAME_TAKEN, {
          usuario: USERNAME_TAKEN,
        });
      }
      throw error;
    }
    return { usuario };
  }
}
