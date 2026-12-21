import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { AltaRespuesta, FortiAlta } from '@inventario/shared';
import { contextOf } from '../../auth/current-user.js';
import type { SessionUser } from '../../auth/session.service.js';
import { FieldsException } from '../../errors/fields.exception.js';
import { Prisma } from '../../generated/prisma/client.js';
import { RegistroConflictError, translateAltaError } from '../../prisma/database-error.js';
import { TransactionService, type Tx } from '../../prisma/transaction.service.js';
import type { AltaInput } from './alta.dto.js';

const INVALID = 'Hay datos que no son válidos.';

const invalid = (campo: string, mensaje: string): FieldsException =>
  new FieldsException(400, 'invalid_request', INVALID, { [campo]: mensaje });

// The alta of a record of the inventory (HU-07, D-121): the only way to create a red or a VLAN. The forti that is typed
// and does not exist is added to the catalog in the same transaction and with the same `cambio_id`, so the history shows
// one save and no loose forti stays if the alta fails (HU-06). The database is the barrier (unique names, formats,
// who writes, D-96, D-97); this service gives the errors a clear message and asks for what the database allows but
// the rules do not: a red that is not eliminated and a forti that is active.
@Injectable()
export class AltaService {
  constructor(private readonly transaction: TransactionService) {}

  async crear(actor: SessionUser, alta: AltaInput): Promise<AltaRespuesta> {
    const context = contextOf(actor, { cambioId: randomUUID() });
    try {
      return await this.transaction.run(context, async (tx) => {
        const fortiId = await this.resolverForti(tx, alta.datos.forti);
        const comun = {
          nombre: alta.datos.nombre,
          forti_id: fortiId,
          descripcion: alta.datos.descripcion ?? null,
          segmento_cidr: alta.datos.segmentoCidr ?? null,
          estado: alta.datos.activo ? ('activo' as const) : ('inactivo' as const),
          notas: alta.datos.notas ?? null,
        };
        if (alta.entidad === 'red') {
          const red = await tx.red.create({ data: comun, select: { id: true } });
          return { id: red.id };
        }
        await this.exigirRedVigente(tx, alta.datos.redId);
        const vlan = await tx.vlan.create({
          data: {
            ...comun,
            red_id: alta.datos.redId,
            puerta_enlace: alta.datos.puertaEnlace ?? null,
          },
          select: { id: true },
        });
        return { id: vlan.id };
      });
    } catch (error) {
      const translated = translateAltaError(error);
      if (translated instanceof RegistroConflictError && translated.constraint !== undefined) {
        // The message goes under the field that holds the repeated name
        const campo = translated.constraint === 'uq_forti_nombre' ? 'forti' : 'nombre';
        throw new FieldsException(409, 'nombre_duplicado', translated.message, {
          [campo]: translated.message,
        });
      }
      throw translated;
    }
  }

  /**
   * The id of the forti: the one that was chosen, or the one that already has that name (the names are compared
   * without capitals, accents or spaces, like the catalog does), or a new one added now. One that is inactive is not
   * used: it is kept in the records that have it, but it is not offered anymore.
   */
  private async resolverForti(tx: Tx, forti: FortiAlta): Promise<number> {
    if ('id' in forti) {
      const found = await tx.forti.findUnique({
        where: { id: forti.id },
        select: { id: true, activo: true },
      });
      if (found === null) throw invalid('forti', 'Elige un forti de la lista.');
      if (!found.activo) throw invalid('forti', 'Ese forti está desactivado.');
      return found.id;
    }
    const existentes = await tx.$queryRaw<{ id: number; activo: boolean }[]>(Prisma.sql`
      SELECT "id", "activo" FROM forti
       WHERE normalizar_texto("nombre") = normalizar_texto(${forti.nombre})`);
    const existente = existentes[0];
    if (existente !== undefined) {
      if (!existente.activo) throw invalid('forti', 'Ese forti está desactivado.');
      return existente.id;
    }
    return (await tx.forti.create({ data: { nombre: forti.nombre }, select: { id: true } })).id;
  }

  private async exigirRedVigente(tx: Tx, redId: number): Promise<void> {
    const red = await tx.red.findFirst({
      where: { id: redId, eliminado_en: null },
      select: { id: true },
    });
    if (red === null) throw invalid('redId', 'Elige una red que exista.');
  }
}
