import { Injectable } from '@nestjs/common';
import { RegistroConflictError, RegistroNotFoundError } from '../prisma/database-error.js';
import type { TransactionContext } from '../prisma/transaction-context.js';
import { TransactionService, type Tx } from '../prisma/transaction.service.js';
import { validateUpdate, type SolicitudVersion, type UpdateSolicitudData } from './solicitud.js';

// Optimistic concurrency of the solicitud (HT-19, RF-GES-18, D-96). The database sums 1 to `version` in every
// UPDATE (trigger solicitud_antes_de_actualizar) but does not compare it: the comparison is here, inside the
// UPDATE itself (`WHERE id AND version`), so it is one atomic statement. If two people save the same version
// at the same time, PostgreSQL makes the second wait for the row lock, looks at the row again and finds that
// the version changed: it writes nothing and the caller gets "La solicitud cambió, recarga".
// Who may write, the transitions and the closed states are the database's (roles, RLS and triggers, D-97).
@Injectable()
export class SolicitudService {
  constructor(private readonly transaction: TransactionService) {}

  /**
   * Edits the solicitud `id` that the caller saw in `expectedVersion`. Returns the new version.
   * Throws `RegistroConflictError('version_desactualizada')` if the version is no longer the current one and
   * `RegistroNotFoundError` if the solicitud does not exist, is not visible for the role or cannot be
   * modified by it (RLS: someone else's, not assigned to the DBA, already cancelled or finalized).
   */
  async update(
    context: TransactionContext,
    id: number,
    expectedVersion: number,
    data: UpdateSolicitudData,
  ): Promise<SolicitudVersion> {
    const input = validateUpdate(id, expectedVersion, data); // before opening the transaction
    return this.transaction.run(context, (tx) => this.apply(tx, input));
  }

  /**
   * Same, inside a transaction that already exists, for the edits that save more than the solicitud in one
   * go (its tarjetas, the `editada` event of historial_solicitud: HU-24, HU-53). The caller opened `tx` with
   * TransactionService.run, so the role and the app.* variables are already set.
   */
  async updateInTransaction(
    tx: Tx,
    id: number,
    expectedVersion: number,
    data: UpdateSolicitudData,
  ): Promise<SolicitudVersion> {
    return this.apply(tx, validateUpdate(id, expectedVersion, data));
  }

  /**
   * Gives the solicitud to `encargadoId` and takes it (back) to Asignado, with the same version control (HU-27). It is
   * apart from the general edition on purpose: the column of who attends is only the administrador's.
   */
  assignInTransaction(
    tx: Tx,
    id: number,
    expectedVersion: number,
    encargadoId: number,
  ): Promise<SolicitudVersion> {
    return this.apply(tx, {
      id,
      expectedVersion,
      data: { estado: 'asignado', asignado_a_id: encargadoId },
    });
  }

  /** Reopens it in Pendiente with somebody else, in one change (HU-42): the one that attended it is inactive. */
  reopenInTransaction(
    tx: Tx,
    id: number,
    expectedVersion: number,
    encargadoId: number,
  ): Promise<SolicitudVersion> {
    return this.apply(tx, {
      id,
      expectedVersion,
      data: { estado: 'pendiente', asignado_a_id: encargadoId },
    });
  }

  /** The Notas, with the same version control (HU-31): only the department has the grant to write them. */
  notasInTransaction(
    tx: Tx,
    id: number,
    expectedVersion: number,
    notas: string | null,
  ): Promise<SolicitudVersion> {
    return this.apply(tx, { id, expectedVersion, data: { notas } });
  }

  private async apply(
    tx: Tx,
    input: {
      id: number;
      expectedVersion: number;
      data: UpdateSolicitudData & { asignado_a_id?: number; notas?: string | null };
    },
  ): Promise<SolicitudVersion> {
    try {
      return await tx.solicitud.update({
        where: { id: input.id, version: input.expectedVersion },
        data: input.data,
        select: { id: true, version: true }, // never the Notas: the programador cannot read them
      });
    } catch (error) {
      // P2025 is Prisma saying that the UPDATE matched no row; the transaction is still usable. Any other
      // error (a trigger or a privilege of the database) is not ours to hide.
      if ((error as { code?: unknown } | undefined)?.code !== 'P2025') throw error;
    }
    // Why did it match nothing? Under RLS a row the role cannot update looks the same as a row that
    // changed, so the row is read again (the role may not see it at all).
    const current = await tx.solicitud.findUnique({
      where: { id: input.id },
      select: { version: true },
    });
    if (current && current.version !== input.expectedVersion) {
      throw new RegistroConflictError('version_desactualizada', 'La solicitud cambió, recarga.');
    }
    throw new RegistroNotFoundError('La solicitud no existe o no se puede modificar.');
  }
}
