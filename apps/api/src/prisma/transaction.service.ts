import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from './prisma.service.js';
import { type TransactionContext, validateContext } from './transaction-context.js';

export type Tx = Prisma.TransactionClient;

// The only way to reach the database (D-97, HT-05.3). app_api has no privileges of its own, so every
// query, reads included, runs inside a transaction that starts with SET LOCAL ROLE and the app.* variables.
// Both are LOCAL to the transaction: when it ends they disappear, so a pooled connection never carries
// the identity of a previous request.
@Injectable()
export class TransactionService implements OnModuleInit {
  private readonly logger = new Logger(TransactionService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit(): Promise<void> {
    const row = await this.checkConnection();
    this.logger.log(
      `Database connected as ${row.sessionUser}; role assumed for the check: ${row.currentUser}.`,
    );
  }

  /**
   * Runs `fn` in an interactive transaction with the role and variables of `context`.
   * Commits if `fn` returns; rolls back everything if it throws.
   */
  async run<T>(context: TransactionContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
    const variables = validateContext(context); // throws before opening the transaction
    return this.prisma.$transaction(async (tx) => {
      // The role comes from a fixed list (validated above): an identifier cannot be a parameter.
      await tx.$executeRaw(Prisma.sql`SET LOCAL ROLE ${Prisma.raw(context.rol)}`);
      if (variables.length > 0) {
        // true = local to this transaction. The values travel as parameters.
        await tx.$queryRaw`SELECT set_config(v.name, v.value, true)
          FROM unnest(${variables.map(([name]) => name)}::text[], ${variables.map(([, value]) => value)}::text[]) AS v(name, value)`;
      }
      return fn(tx);
    });
  }

  // Checks that the connection works and that app_api can assume a role (only one role, without
  // inheriting its privileges). Used at startup and by GET /api/health.
  async checkConnection(): Promise<{ sessionUser: string; currentUser: string }> {
    const [row] = await this.run(
      { rol: 'rol_login' },
      (tx) =>
        tx.$queryRaw<
          { sessionUser: string; currentUser: string }[]
        >`SELECT session_user AS "sessionUser", current_user AS "currentUser"`,
    );
    return row;
  }
}
