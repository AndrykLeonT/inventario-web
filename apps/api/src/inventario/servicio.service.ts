import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { translateServicioError } from '../prisma/database-error.js';
import type { TransactionContext } from '../prisma/transaction-context.js';
import { TransactionService } from '../prisma/transaction.service.js';
import { isTipoServicio, validateRelaciones, type CrearServicioInput } from './servicio.js';

// The only way to create a servicio (HT-17). A servicio and its extension go in one transaction and share the
// same cambio_id, so the history shows them as one save (D-84, D-95). The database is the barrier (type of the
// extension, extension required at COMMIT, rules of servicio_relacion); this service gives the errors a clear
// message (D-96). Who may do it is decided by the role in `context` and RLS (D-97): the programador cannot.
@Injectable()
export class ServicioService {
  constructor(private readonly transaction: TransactionService) {}

  /** Creates the servicio and its extension. Returns the id and the type. */
  async crear(
    context: TransactionContext,
    input: CrearServicioInput,
  ): Promise<{ id: number; tipo: CrearServicioInput['tipo'] }> {
    // Read as `unknown` on purpose: the caller may send anything at run time (a DTO is not validated yet),
    // and after the guard TypeScript would take `input.tipo` for `never` in the message.
    const tipoPedido: unknown = (input as { tipo?: unknown } | undefined)?.tipo;
    if (!isTipoServicio(tipoPedido))
      throw new Error(`Unknown servicio type: ${String(tipoPedido)}`);
    const cambioId = context.cambioId ?? randomUUID();
    try {
      return await this.transaction.run({ ...context, cambioId }, async (tx) => {
        const servicio = await tx.servicio.create({
          data: { ...input.servicio, tipo: input.tipo },
          select: { id: true },
        });
        const servicio_id = servicio.id;
        switch (input.tipo) {
          case 'aplicacion':
            await tx.aplicacion.create({
              data: { ...input.extension, servicio_id },
              select: { servicio_id: true },
            });
            break;
          case 'api':
            await tx.api.create({
              data: { ...input.extension, servicio_id },
              select: { servicio_id: true },
            });
            break;
          case 'base_datos':
            await tx.base_datos.create({
              data: { ...input.extension, servicio_id },
              select: { servicio_id: true },
            });
            break;
        }
        return { id: servicio_id, tipo: input.tipo };
      });
    } catch (error) {
      throw translateServicioError(error);
    }
  }

  /**
   * Replaces what `origenId` consumes or queries with exactly `destinoIds` (D-80). Only the rows that change
   * are written, so the history shows the relations added and removed, not the ones that stay.
   */
  async reemplazarRelaciones(
    context: TransactionContext,
    origenId: number,
    destinoIds: number[],
  ): Promise<void> {
    const destinos = validateRelaciones(origenId, destinoIds);
    try {
      await this.transaction.run(
        { ...context, cambioId: context.cambioId ?? randomUUID() },
        async (tx) => {
          await tx.servicio_relacion.deleteMany({
            where: { origen_id: origenId, destino_id: { notIn: destinos } },
          });
          await tx.servicio_relacion.createMany({
            data: destinos.map((destino_id) => ({ origen_id: origenId, destino_id })),
            skipDuplicates: true, // the ones already there stay as they are
          });
        },
      );
    } catch (error) {
      throw translateServicioError(error);
    }
  }
}
