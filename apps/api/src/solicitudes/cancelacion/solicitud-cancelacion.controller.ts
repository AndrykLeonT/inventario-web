import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { contextOf, CurrentUser } from '../../auth/current-user.js';
import { Roles } from '../../auth/decorators.js';
import type { SessionUser } from '../../auth/session.service.js';
import { TransactionService } from '../../prisma/transaction.service.js';
import { SolicitudAccessService } from '../solicitud-access.service.js';
import { parseCancelacion } from './solicitud-cancelacion.dto.js';
import { SolicitudCancelacionService } from './solicitud-cancelacion.service.js';

// Cancelling my solicitud (HU-25): someone else's is a 404 and a closed one a 403 (access policy). The department
// cancels them in its own tasks (H7).
@Controller('solicitudes')
@Roles('programador')
export class SolicitudCancelacionController {
  constructor(
    private readonly cancelacion: SolicitudCancelacionService,
    private readonly access: SolicitudAccessService,
    private readonly transaction: TransactionService,
  ) {}

  /** POST /api/solicitudes/12/cancelar `{ version, motivo? }` → `{ id, version }` */
  @Post(':id/cancelar')
  @HttpCode(200)
  cancelar(@CurrentUser() actor: SessionUser, @Param('id') id: string, @Body() body: unknown) {
    const numero = /^[1-9]\d{0,8}$/.test(id) ? Number(id) : 0;
    const datos = parseCancelacion(body);
    return this.transaction.run(contextOf(actor), async (tx) => {
      await this.access.authorize(tx, actor, 'cancelar', numero);
      return this.cancelacion.cancelar(tx, actor.usuarioId, numero, datos);
    });
  }
}
