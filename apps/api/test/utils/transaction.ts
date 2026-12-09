// TransactionService wired to the test database, for the specs that exercise the real application path
// (HT-05.3): the same helper NestJS uses, connected as app_api to "inventario_pruebas".
// Every test ends in rollback (see `inRollback`), so nothing stays in the database.
import type { ConfigService } from '@nestjs/config';
import { Prisma } from '../../src/generated/prisma/client.js';
import { TEST_DATABASE, databaseUrl, readConnection } from '../../scripts/lib/create-database.ts';
import { readDatabaseError } from '../../src/prisma/database-error.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import {
  ROLES_BASE,
  validateContext,
  type RolBase,
  type TransactionContext,
} from '../../src/prisma/transaction-context.js';
import { TransactionService, type Tx } from '../../src/prisma/transaction.service.js';

const { appUrl } = readConnection();

export const prisma = new PrismaService({
  get: () => databaseUrl(appUrl, TEST_DATABASE),
} as unknown as ConfigService<never, true>);

export const database = new TransactionService(prisma);

/** For `afterAll`: closes the connection pool of the spec file. */
export const closeDatabase = (): Promise<void> => prisma.$disconnect();

class Rollback extends Error {}

/**
 * Runs `fn` through TransactionService.run with the given context and always rolls back at the end.
 * Returns what `fn` returned. If `fn` throws, the error propagates (after the rollback).
 */
export async function inRollback<T>(
  context: TransactionContext,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  let result: T | undefined;
  await database
    .run(context, async (tx) => {
      result = await fn(tx);
      throw new Rollback();
    })
    .catch((error: unknown) => {
      if (!(error instanceof Rollback)) throw error;
    });
  return result as T;
}

export type { Tx };

/**
 * The error of a statement rejected by the database, as { code, message }: what PostgreSQL said, which
 * Prisma's own `error.message` hides ("User was denied access on the database"). The reading lives in the
 * application (src/prisma/database-error.ts), which needs it too to give clear messages (HT-06).
 */
export function databaseError(error: unknown): { code?: string; message: string } {
  const { code, message } = readDatabaseError(error);
  return { code, message };
}

/** Requires `promise` to be rejected by the database with a message that matches `pattern`. */
export async function expectDatabaseRejection(
  promise: Promise<unknown>,
  pattern: RegExp,
): Promise<{ code?: string; message: string }> {
  const outcome = await promise.then(
    () => undefined,
    (error: unknown) => ({ error }),
  );
  if (!outcome) throw new Error('Expected the database to reject the operation, but it ran.');
  const detail = databaseError(outcome.error);
  if (!pattern.test(detail.message)) {
    throw new Error(`Expected a rejection matching ${pattern}, but it was: ${detail.message}`, {
      cause: outcome.error,
    });
  }
  return detail;
}

/**
 * Changes role and user inside a test transaction: prepare data as administrador, then look at it as another
 * role. (The application never does this: one request, one role. app_api may go back with RESET ROLE.)
 */
export async function actAs(tx: Tx, rol: RolBase, usuarioId?: number): Promise<void> {
  if (!ROLES_BASE.includes(rol)) throw new Error(`Unknown database role: ${rol}`);
  await tx.$executeRaw`RESET ROLE`;
  await tx.$executeRaw(Prisma.sql`SET LOCAL ROLE ${Prisma.raw(rol)}`);
  await tx.$queryRaw`SELECT set_config('app.usuario_id', ${usuarioId === undefined ? '' : String(usuarioId)}, true)`;
}

const APP_VARIABLES = ['app.solicitud_id', 'app.accion', 'app.nota', 'app.cambio_id'] as const;

/**
 * A TransactionService stand-in that reuses the transaction `tx` of the test instead of opening another, so
 * a service can be exercised and the test still ends in rollback. It assumes the role and sets the variables
 * exactly as the real one does (same validateContext).
 */
export function transactionOver(tx: Tx): TransactionService {
  return {
    run: async <T>(context: TransactionContext, fn: (tx: Tx) => Promise<T>) => {
      await actAs(tx, context.rol, context.usuarioId);
      for (const name of APP_VARIABLES) await tx.$queryRaw`SELECT set_config(${name}, '', true)`;
      for (const [name, value] of validateContext(context)) {
        if (name !== 'app.usuario_id')
          await tx.$queryRaw`SELECT set_config(${name}, ${value}, true)`;
      }
      return fn(tx);
    },
  } as unknown as TransactionService;
}
