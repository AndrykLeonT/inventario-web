import { Injectable } from '@nestjs/common';
import type { EntidadListado } from '@inventario/shared';
import { contextOf } from '../../auth/current-user.js';
import type { SessionUser } from '../../auth/session.service.js';
import {
  RegistroConflictError,
  RegistroNotFoundError,
  translateDatabaseError,
} from '../../prisma/database-error.js';
import { TransactionService, type Tx } from '../../prisma/transaction.service.js';

/** What the nine types have in common for this: its table and, for a servicio, the type that it has to be. */
const TABLA = {
  red: ['red'],
  vlan: ['vlan'],
  ip: ['ip'],
  host_fisico: ['host_fisico'],
  servidor_virtual: ['servidor_virtual'],
  proyecto: ['proyecto'],
  aplicacion: ['servicio', 'aplicacion'],
  api: ['servicio', 'api'],
  base_datos: ['servicio', 'base_datos'],
} as const satisfies Record<EntidadListado, readonly [string, string?]>;

interface Delegate {
  findFirst(args: {
    where: object;
    select: { estado: true; eliminado_en: true };
  }): Promise<{ estado: 'activo' | 'inactivo'; eliminado_en: Date | null } | null>;
  updateMany(args: { where: object; data: object }): Promise<{ count: number }>;
}

// Activate or inactivate a record of the inventory (HU-45, D-57, D-130). The change is one UPDATE that only touches
// a record that is current and in the opposite state, so two people pressing the button cannot both win; the
// trigger of the history writes `activar` or `inactivar` with whoever signs. The role of the database does the
// permission (D-97): the programador cannot write these tables.
@Injectable()
export class EstadoService {
  constructor(private readonly transaction: TransactionService) {}

  async cambiar(
    actor: SessionUser,
    entidad: EntidadListado,
    id: number,
    activo: boolean,
  ): Promise<{ id: number; estado: 'activo' | 'inactivo' }> {
    const estado = activo ? 'activo' : 'inactivo';
    try {
      await this.transaction.run(contextOf(actor), (tx) => this.aplicar(tx, entidad, id, estado));
    } catch (error) {
      throw translateDatabaseError(error);
    }
    return { id, estado };
  }

  private async aplicar(
    tx: Tx,
    entidad: EntidadListado,
    id: number,
    estado: 'activo' | 'inactivo',
  ): Promise<void> {
    const [tabla, tipo] = TABLA[entidad] as readonly [keyof Tx, string?];
    const delegate = tx[tabla] as unknown as Delegate;
    const dePropio = { id, ...(tipo !== undefined && { tipo }) };
    const { count } = await delegate.updateMany({
      where: {
        ...dePropio,
        eliminado_en: null,
        estado: estado === 'activo' ? 'inactivo' : 'activo',
      },
      data: { estado },
    });
    if (count === 1) return;
    // It did not change: say why
    const actual = await delegate.findFirst({
      where: dePropio,
      select: { estado: true, eliminado_en: true },
    });
    if (actual === null) throw new RegistroNotFoundError('No se encontró ese registro.');
    if (actual.eliminado_en !== null) {
      throw new RegistroConflictError(
        'registro_eliminado',
        'El registro está eliminado. Restáuralo para poder cambiar su estado.',
      );
    }
    throw new RegistroConflictError(
      'estado_sin_cambio',
      actual.estado === 'activo' ? 'El registro ya está activo.' : 'El registro ya está inactivo.',
    );
  }
}
