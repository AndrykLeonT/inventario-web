import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { RolUsuario } from '../prisma/transaction-context.js';
import { TransactionService } from '../prisma/transaction.service.js';
import { SESSION_CLEANUP_INTERVAL_MS, SESSION_IDLE_MS } from './auth.constants.js';

/** Who a valid session belongs to; what the guard of HT-04.3 puts in the context of the request. */
export interface SessionUser {
  usuarioId: number;
  nombreCompleto: string;
  rol: RolUsuario;
  /** The initial or temporary password must be changed before anything else (HU-04). */
  debeCambiarContrasena: boolean;
}

/** 32 random bytes in base64url: 43 characters. Anything else cannot be a token, so it never reaches the database. */
const TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/;

/** What is stored in `sesion.id`: the SHA-256 of the token, so a copy of the database holds no usable session. */
const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

// Sessions in the server (D-88, HT-04.1). The browser only keeps a random token in a cookie; the database
// keeps its hash and when it expires. Everything goes through `rol_login` (D-97), the role for authenticating.
// `sesion` is updated on almost every request (it is why the table has a low fillfactor and no index on
// the dates: db/01), so renewing here is the normal path, not an extra.
@Injectable()
export class SessionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SessionService.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly transaction: TransactionService) {}

  /** Starts the periodic deletion of expired sessions. */
  onModuleInit(): void {
    this.timer = setInterval(() => {
      this.deleteExpired().catch((error: unknown) => {
        // A failed cleanup must never bring the API down: the next one will try again.
        this.logger.error(
          error instanceof Error ? error : `Session cleanup failed: ${String(error)}`,
          { event: 'session_cleanup_failed' },
        );
      });
    }, SESSION_CLEANUP_INTERVAL_MS);
    this.timer.unref(); // it must not keep the process alive
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  /** Opens a session for `usuarioId` and returns its token, which goes to the cookie and is never stored. */
  async create(usuarioId: number): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.transaction.run({ rol: 'rol_login' }, (tx) =>
      tx.sesion.create({
        data: {
          id: hashToken(token),
          usuario_id: usuarioId,
          expira_en: new Date(Date.now() + SESSION_IDLE_MS),
        },
        select: { id: true },
      }),
    );
    return token;
  }

  /**
   * The user of the session, or `null` if the token is missing, unknown, expired or of a deactivated user.
   * A valid session is renewed: it expires SESSION_IDLE_MINUTES after this request.
   */
  async validate(token: string | undefined): Promise<SessionUser | null> {
    if (!token || !TOKEN_FORMAT.test(token)) return null;
    const id = hashToken(token);
    return this.transaction.run({ rol: 'rol_login' }, async (tx) => {
      const now = new Date();
      // One statement decides and renews, so a session that expires or is closed in between is not revived.
      const { count } = await tx.sesion.updateMany({
        where: { id, expira_en: { gt: now }, usuario: { activo: true } },
        data: { ultima_actividad_en: now, expira_en: new Date(now.getTime() + SESSION_IDLE_MS) },
      });
      if (count === 0) return null;
      const sesion = await tx.sesion.findUnique({
        where: { id },
        select: {
          usuario: {
            select: { id: true, nombre_completo: true, rol: true, debe_cambiar_contrasena: true },
          },
        },
      });
      if (!sesion) return null;
      const { usuario } = sesion;
      return {
        usuarioId: usuario.id,
        nombreCompleto: usuario.nombre_completo,
        rol: usuario.rol,
        debeCambiarContrasena: usuario.debe_cambiar_contrasena,
      };
    });
  }

  /** Closes the session (log out). Closing one that does not exist is not an error. */
  async destroy(token: string | undefined): Promise<void> {
    if (!token || !TOKEN_FORMAT.test(token)) return;
    await this.transaction.run({ rol: 'rol_login' }, (tx) =>
      tx.sesion.deleteMany({ where: { id: hashToken(token) } }),
    );
  }

  /** Closes every session of a user: the account was deactivated or its password was reset by an administrator (HU-03). */
  async destroyAll(usuarioId: number): Promise<number> {
    return this.destroyOthers(usuarioId, undefined);
  }

  /**
   * Closes every session of the user except the one with `keepToken` (the person who just changed the password
   * stays in; whoever else was in with the old one is out). Without a valid token it closes all of them.
   */
  async destroyOthers(usuarioId: number, keepToken: string | undefined): Promise<number> {
    const keep = keepToken && TOKEN_FORMAT.test(keepToken) ? hashToken(keepToken) : undefined;
    const { count } = await this.transaction.run({ rol: 'rol_login' }, (tx) =>
      tx.sesion.deleteMany({
        where: { usuario_id: usuarioId, ...(keep ? { id: { not: keep } } : {}) },
      }),
    );
    return count;
  }

  /** Deletes the expired sessions and returns how many there were. */
  async deleteExpired(): Promise<number> {
    const { count } = await this.transaction.run({ rol: 'rol_login' }, (tx) =>
      tx.sesion.deleteMany({ where: { expira_en: { lt: new Date() } } }),
    );
    return count;
  }
}
