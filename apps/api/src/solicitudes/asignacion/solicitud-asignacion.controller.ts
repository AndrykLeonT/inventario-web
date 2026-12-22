import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { contextOf, CurrentUser } from '../../auth/current-user.js';
import { Roles } from '../../auth/decorators.js';
import type { SessionUser } from '../../auth/session.service.js';
import { TransactionService } from '../../prisma/transaction.service.js';
import { SolicitudAccessService } from '../solicitud-access.service.js';
import { parseAsignacion } from './solicitud-asignacion.dto.js';
import { SolicitudAsignacionService } from './solicitud-asignacion.service.js';

// Assigning and reassigning (HU-27): only the administrador; a closed solicitud is a 403 (access policy).
@Controller('solicitudes')
@Roles('administrador')
export class SolicitudAsignacionController {
  constructor(
    private readonly asignacion: SolicitudAsignacionService,
    private readonly access: SolicitudAccessService,
    private readonly transaction: TransactionService,
  ) {}

  /** GET /api/solicitudes/encargados: who can attend a solicitud, with their load. */
  @Get('encargados')
  encargados(@CurrentUser() actor: SessionUser) {
    return this.transaction.run(contextOf(actor), (tx) => this.asignacion.encargados(tx));
  }

  /** POST /api/solicitudes/12/asignar `{ version, encargadoId, motivo? }` → `{ id, version }` */
  @Post(':id/asignar')
  @HttpCode(200)
  asignar(@CurrentUser() actor: SessionUser, @Param('id') id: string, @Body() body: unknown) {
    const numero = /^[1-9]\d{0,8}$/.test(id) ? Number(id) : 0;
    const datos = parseAsignacion(body);
    return this.transaction.run(contextOf(actor), async (tx) => {
      await this.access.authorize(tx, actor, 'asignar', numero);
      return this.asignacion.asignar(tx, actor.usuarioId, numero, datos);
    });
  }
}
