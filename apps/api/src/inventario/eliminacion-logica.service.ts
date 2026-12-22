import { Injectable } from '@nestjs/common';
import { RegistroConflictError, translateDatabaseError } from '../prisma/database-error.js';
import type { TransactionContext } from '../prisma/transaction-context.js';
import { TransactionService, type Tx } from '../prisma/transaction.service.js';
import { isEliminable, type TablaEliminable } from './eliminacion-logica.js';

/** What every table of ELIMINABLES has in common for these two operations. */
interface EliminableDelegate {
  update(args: { where: object; data: object; select: { id: true } }): Promise<unknown>;
}

const delegateOf = (tx: Tx, tabla: TablaEliminable) => tx[tabla] as unknown as EliminableDelegate;

function validate(tabla: unknown, id: unknown): asserts tabla is TablaEliminable {
  if (!isEliminable(tabla)) throw new Error(`Table without logical deletion: ${String(tabla)}`);
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1) {
    throw new Error('id must be a positive integer.');
  }
}

// Delete and restore a record of the inventory (HT-06). The database decides (triggers of db/02: current
// dependents, deleted parent, unique value, reason); this service only turns its answer into a domain error
// with a clear message (D-96). The user and the role come in `context`, as in any write (D-97).
@Injectable()
export class EliminacionLogicaService {
  constructor(private readonly transaction: TransactionService) {}

  /**
   * Deletes the record. Fails with `dependientes_vigentes` if something current depends on it. `tipo` narrows a
   * servicio to its type, so that an API is not deleted as an aplicación (HU-15).
   */
  async eliminar(
    context: TransactionContext,
    tabla: TablaEliminable,
    id: number,
    tipo?: string,
  ): Promise<void> {
    validate(tabla, id);
    try {
      await this.transaction.run(context, async (tx) => {
        await delegateOf(tx, tabla).update({
          where: { id, eliminado_en: null, ...(tipo !== undefined && { tipo }) },
          data: { eliminado_en: new Date() },
          select: { id: true },
        });
      });
    } catch (error) {
      throw translateDatabaseError(error);
    }
  }

  /**
   * Restores a deleted record. The reason is required and is kept in the history (app.nota). Fails with
   * `padre_eliminado` or `valor_unico_vigente` if it cannot come back.
   */
  async restaurar(
    context: TransactionContext,
    tabla: TablaEliminable,
    id: number,
    motivo: string,
    tipo?: string,
  ): Promise<void> {
    validate(tabla, id);
    const nota = typeof motivo === 'string' ? motivo.trim() : '';
    if (nota === '') {
      throw new RegistroConflictError('motivo_requerido', 'Restaurar exige un motivo.');
    }
    try {
      await this.transaction.run({ ...context, nota }, async (tx) => {
        await delegateOf(tx, tabla).update({
          where: { id, NOT: { eliminado_en: null }, ...(tipo !== undefined && { tipo }) },
          data: { eliminado_en: null },
          select: { id: true },
        });
      });
    } catch (error) {
      throw translateDatabaseError(error);
    }
  }
}
