import { Injectable } from '@nestjs/common';
import type { CatalogosSolicitud } from '@inventario/shared';
import { contextOf } from '../../auth/current-user.js';
import type { SessionUser } from '../../auth/session.service.js';
import { TransactionService, type Tx } from '../../prisma/transaction.service.js';

// The lists of the tarjetas of a solicitud (HU-21.2, D-135): only id and name of the active values. It is not
// /api/catalogos: that one maintains them and counts their use over the inventory, which the programador cannot read.
@Injectable()
export class SolicitudCatalogosService {
  constructor(private readonly transaction: TransactionService) {}

  get(actor: SessionUser): Promise<CatalogosSolicitud> {
    return this.transaction.run(contextOf(actor), (tx) => leerCatalogos(tx));
  }
}

/** The active values and, when editing, the ones that the solicitud already uses even if they were deactivated. */
export async function leerCatalogos(
  tx: Tx,
  usados: Partial<Record<keyof CatalogosSolicitud, number[]>> = {},
): Promise<CatalogosSolicitud> {
  const consulta = (lista: keyof CatalogosSolicitud) => ({
    where: { OR: [{ activo: true }, { id: { in: usados[lista] ?? [] } }] },
    select: { id: true, nombre: true } as const,
    orderBy: { nombre: 'asc' } as const,
  });
  return {
    tipoComponente: await tx.tipo_componente.findMany(consulta('tipoComponente')),
    arquitectura: await tx.arquitectura.findMany(consulta('arquitectura')),
    despliegue: await tx.despliegue.findMany(consulta('despliegue')),
    criticidad: await tx.criticidad.findMany(consulta('criticidad')),
    estiloApi: await tx.estilo_api.findMany(consulta('estiloApi')),
  };
}
