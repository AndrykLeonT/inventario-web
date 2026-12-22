import { Injectable } from '@nestjs/common';
import type { EdicionRespuesta, EntidadEdicion, ValoresEdicion } from '@inventario/shared';
import { contextOf } from '../../auth/current-user.js';
import type { SessionUser } from '../../auth/session.service.js';
import { RegistroConflictError, RegistroNotFoundError } from '../../prisma/database-error.js';
import { TransactionService } from '../../prisma/transaction.service.js';
import { LECTURAS_EDICION } from './edicion.registry.js';

// What a form of editing starts with (HU-49, D-131): the values of the record with the names of the alta, and the
// moment of its last save. It is read with the role of the person (D-97) and a record that is eliminated is not given.
@Injectable()
export class EdicionService {
  constructor(private readonly transaction: TransactionService) {}

  async leer(actor: SessionUser, entidad: EntidadEdicion, id: number): Promise<EdicionRespuesta> {
    const filas = await this.transaction.run(contextOf(actor), (tx) =>
      tx.$queryRaw<{ eliminado: boolean; actualizado_en: string; valores: ValoresEdicion }[]>(
        LECTURAS_EDICION[entidad](id),
      ),
    );
    const fila = filas[0];
    if (fila === undefined) throw new RegistroNotFoundError('No se encontró ese registro.');
    if (fila.eliminado) {
      throw new RegistroConflictError(
        'registro_eliminado',
        'El registro está eliminado. Restáuralo para poder editarlo.',
      );
    }
    return { entidad, id, actualizadoEn: fila.actualizado_en, valores: fila.valores };
  }
}
