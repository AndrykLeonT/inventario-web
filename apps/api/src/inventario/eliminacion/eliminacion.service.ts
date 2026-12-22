import { Injectable } from '@nestjs/common';
import type { EntidadListado, ImpactoEliminacion, RegistroImpacto } from '@inventario/shared';
import { contextOf } from '../../auth/current-user.js';
import type { SessionUser } from '../../auth/session.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { RegistroConflictError, RegistroNotFoundError } from '../../prisma/database-error.js';
import { TransactionService, type Tx } from '../../prisma/transaction.service.js';
import { EliminacionLogicaService } from '../eliminacion-logica.service.js';
import { DEFINICIONES_ELIMINACION } from './eliminacion.registry.js';

const NOT_FOUND = 'No se encontró ese registro.';

interface Delegate {
  findFirst(args: {
    where: object;
    select: { eliminado_en: true };
  }): Promise<{ eliminado_en: Date | null } | null>;
}

// Delete and restore a record of the inventory (HU-15, D-76, D-87, D-132). The writing is EliminacionLogicaService
// (HT-06), and the database refuses what cannot be done (db/02); this adds what the screen needs to say why before
// and after. The role of the database does the permission (D-97).
@Injectable()
export class EliminacionService {
  constructor(
    private readonly transaction: TransactionService,
    private readonly eliminacion: EliminacionLogicaService,
  ) {}

  /** What is in the way of deleting or restoring the record, and what deleting it changes. */
  async impacto(
    actor: SessionUser,
    entidad: EntidadListado,
    id: number,
  ): Promise<ImpactoEliminacion> {
    const definicion = DEFINICIONES_ELIMINACION[entidad];
    return this.transaction.run(contextOf(actor), async (tx) => {
      const eliminado = await this.estaEliminado(tx, entidad, id);
      const registros = async (consulta?: (id: number) => Prisma.Sql) =>
        consulta ? tx.$queryRaw<RegistroImpacto[]>(consulta(id)) : [];
      const direccion =
        !eliminado && definicion.ip
          ? await tx.$queryRaw<{ direccion: string }[]>(definicion.ip(id))
          : [];
      return {
        eliminado,
        dependientes: eliminado ? [] : await registros(definicion.dependientes),
        usadoPor: eliminado || !definicion.usadoPor ? [] : await registros(definicion.usadoPor),
        padresEliminados:
          !eliminado || !definicion.padresEliminados
            ? []
            : await registros(definicion.padresEliminados),
        ip: direccion[0]?.direccion ?? null,
      };
    });
  }

  async eliminar(actor: SessionUser, entidad: EntidadListado, id: number): Promise<{ id: number }> {
    const { tabla, tipo } = DEFINICIONES_ELIMINACION[entidad];
    try {
      await this.eliminacion.eliminar(contextOf(actor), tabla, id, tipo);
    } catch (error) {
      if (!(error instanceof RegistroNotFoundError)) throw error;
      // Nothing changed: it does not exist, or somebody else deleted it first
      if (await this.consultarEliminado(actor, entidad, id)) {
        throw new RegistroConflictError('registro_eliminado', 'El registro ya está eliminado.');
      }
      throw error;
    }
    return { id };
  }

  async restaurar(
    actor: SessionUser,
    entidad: EntidadListado,
    id: number,
    motivo: string,
  ): Promise<{ id: number }> {
    const { tabla, tipo } = DEFINICIONES_ELIMINACION[entidad];
    try {
      await this.eliminacion.restaurar(contextOf(actor), tabla, id, motivo, tipo);
    } catch (error) {
      if (!(error instanceof RegistroNotFoundError)) throw error;
      if (!(await this.consultarEliminado(actor, entidad, id))) {
        throw new RegistroConflictError('registro_vigente', 'El registro no está eliminado.');
      }
      throw error;
    }
    return { id };
  }

  private consultarEliminado(
    actor: SessionUser,
    entidad: EntidadListado,
    id: number,
  ): Promise<boolean> {
    return this.transaction.run(contextOf(actor), (tx) => this.estaEliminado(tx, entidad, id));
  }

  /** Whether it is deleted; a record that does not exist (or is another type of servicio) is not found. */
  private async estaEliminado(tx: Tx, entidad: EntidadListado, id: number): Promise<boolean> {
    const { tabla, tipo } = DEFINICIONES_ELIMINACION[entidad];
    const delegate = tx[tabla] as unknown as Delegate;
    const registro = await delegate.findFirst({
      where: { id, ...(tipo !== undefined && { tipo }) },
      select: { eliminado_en: true },
    });
    if (registro === null) throw new RegistroNotFoundError(NOT_FOUND);
    return registro.eliminado_en !== null;
  }
}
