import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { rolBaseDe, type TransactionContext } from '../prisma/transaction-context.js';
import type { SessionUser } from './session.service.js';

/** What the guard adds to the request of a logged-in user. */
export interface AuthenticatedRequest {
  user?: SessionUser;
}

/**
 * The user of the request. The guard has already set it, so it only fails if the route is `@Public()`
 * (there is no user there) and still asks for one: a programming error, not the client's.
 */
export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
  if (!user) throw new Error('CurrentUser used on a route without a session (is it @Public()?).');
  return user;
});

/**
 * The context of the transaction of this request (D-97): the database role comes from the role of the
 * authenticated user and the signer is the user, never anything the client sent. `extra` adds what the
 * operation needs (solicitud, accion, nota...).
 */
export function contextOf(
  user: SessionUser,
  extra: Omit<TransactionContext, 'rol' | 'usuarioId'> = {},
): TransactionContext {
  return { ...extra, rol: rolBaseDe(user.rol), usuarioId: user.usuarioId };
}
