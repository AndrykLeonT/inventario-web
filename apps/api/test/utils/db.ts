// Utilities to test the database and role-based rejections (HT-22).
// Everything runs against the test database and inside a transaction that always ends in ROLLBACK:
// the tests leave no data and do not get in each other's way.
import pg from 'pg';
import { TEST_DATABASE, databaseUrl, readConnection } from '../../scripts/lib/create-database.ts';

export const ROLES = ['rol_login', 'rol_programador', 'rol_dba', 'rol_administrador'] as const;
export type Role = (typeof ROLES)[number];

/** What PostgreSQL returns when a table/column privilege or a row-level security (RLS) policy is missing. */
export const PERMISSION_PATTERN = /permission denied|row-level security/i;

async function inTransaction<T>(
  url: string,
  prepare: (client: pg.Client) => Promise<void>,
  fn: (client: pg.Client) => Promise<T>,
): Promise<T> {
  if (!url.endsWith(`/${TEST_DATABASE}`)) {
    throw new Error(`Tests may only use the "${TEST_DATABASE}" database.`);
  }
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('BEGIN');
    await prepare(client);
    return await fn(client);
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    await client.end();
  }
}

/**
 * Superuser with user "1" (the initial administrator) to prepare data or inspect the database.
 * Ends in ROLLBACK.
 */
export function asAdmin<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const { adminUrl } = readConnection();
  return inTransaction(
    databaseUrl(adminUrl, TEST_DATABASE),
    async (c) => void (await c.query(`SELECT set_config('app.usuario_id', '1', true)`)),
    fn,
  );
}

/**
 * Does what NestJS does on every request (D-97): connects as app_api, opens a transaction, assumes the
 * role with SET LOCAL ROLE and sets app.usuario_id. Ends in ROLLBACK.
 * Pass `null` as the role to test app_api as is, without assuming any (it must not be able to do anything).
 */
export function inTransactionAs<T>(
  role: Role | null,
  userId: number,
  fn: (client: pg.Client) => Promise<T>,
): Promise<T> {
  if (role !== null && !ROLES.includes(role)) throw new Error(`Unknown role: ${role}`);
  const { appUrl } = readConnection();
  return inTransaction(
    databaseUrl(appUrl, TEST_DATABASE),
    async (c) => {
      if (role !== null) await c.query(`SET LOCAL ROLE ${pg.escapeIdentifier(role)}`);
      await c.query(`SELECT set_config('app.usuario_id', $1, true)`, [String(userId)]);
    },
    fn,
  );
}

/**
 * Requires the query to be rejected with a message matching `pattern` (by default, missing privilege or RLS).
 * Uses a SAVEPOINT: after the rejection the transaction is still usable, so more checks can be chained.
 * Fails if the query runs without error or if the error is of another kind (so a syntax error is not
 * mistaken for a rejection).
 */
export async function expectRejection(
  client: pg.Client,
  sql: string,
  { params = [], pattern = PERMISSION_PATTERN }: { params?: unknown[]; pattern?: RegExp } = {},
): Promise<void> {
  await client.query('SAVEPOINT rejection');
  try {
    await client.query(sql, params);
  } catch (error) {
    await client.query('ROLLBACK TO SAVEPOINT rejection');
    const message = error instanceof Error ? error.message : String(error);
    if (!pattern.test(message)) {
      throw new Error(
        `Expected a rejection matching ${pattern}, but the error was: ${message}\nSQL: ${sql}`,
        {
          cause: error,
        },
      );
    }
    return;
  }
  await client.query('ROLLBACK TO SAVEPOINT rejection');
  throw new Error(`Expected a rejection, but the query ran without error.\nSQL: ${sql}`);
}
