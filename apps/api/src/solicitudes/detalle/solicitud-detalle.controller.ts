import { Controller, Get, Param } from '@nestjs/common';
import { contextOf, CurrentUser } from '../../auth/current-user.js';
import { Roles } from '../../auth/decorators.js';
import type { SessionUser } from '../../auth/session.service.js';
import { TransactionService } from '../../prisma/transaction.service.js';
import { SolicitudAccessService } from '../solicitud-access.service.js';
import { SolicitudDetalleService } from './solicitud-detalle.service.js';

// The detail of my solicitud (HU-23). The access policy and the reading go in the same transaction.
// The detail of the department comes with HU-54.
@Controller('solicitudes')
@Roles('programador')
export class SolicitudDetalleController {
  constructor(
    private readonly detalle: SolicitudDetalleService,
    private readonly access: SolicitudAccessService,
    private readonly transaction: TransactionService,
  ) {}

  /** GET /api/solicitudes/12: someone else's is a 404, as one that does not exist. */
  @Get(':id')
  get(@CurrentUser() actor: SessionUser, @Param('id') id: string) {
    const numero = /^[1-9]\d{0,8}$/.test(id) ? Number(id) : 0;
    return this.transaction.run(contextOf(actor), async (tx) => {
      await this.access.authorize(tx, actor, 'ver', numero);
      return this.detalle.get(tx, numero);
    });
  }
}
