import { Injectable } from '@nestjs/common';
import type { CatalogosSolicitud } from '@inventario/shared';
import { contextOf } from '../../auth/current-user.js';
import type { SessionUser } from '../../auth/session.service.js';
import { TransactionService } from '../../prisma/transaction.service.js';

// The lists of the tarjetas of a solicitud (HU-21.2, D-135): only id and name of the active values. It is not
// /api/catalogos: that one maintains them and counts their use over the inventory, which the programador cannot read.
@Injectable()
export class SolicitudCatalogosService {
  constructor(private readonly transaction: TransactionService) {}

  get(actor: SessionUser): Promise<CatalogosSolicitud> {
    const consulta = {
      where: { activo: true },
      select: { id: true, nombre: true },
      orderBy: { nombre: 'asc' },
    } as const;
    return this.transaction.run(contextOf(actor), async (tx) => ({
      tipoComponente: await tx.tipo_componente.findMany(consulta),
      arquitectura: await tx.arquitectura.findMany(consulta),
      despliegue: await tx.despliegue.findMany(consulta),
      criticidad: await tx.criticidad.findMany(consulta),
      estiloApi: await tx.estilo_api.findMany(consulta),
    }));
  }
}
