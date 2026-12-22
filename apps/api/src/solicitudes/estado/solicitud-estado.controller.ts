import { Body, Controller, HttpCode, Param, Post, Put } from '@nestjs/common';
import { contextOf, CurrentUser } from '../../auth/current-user.js';
import { Roles } from '../../auth/decorators.js';
import type { SessionUser } from '../../auth/session.service.js';
import { TransactionService } from '../../prisma/transaction.service.js';
import { SolicitudAccessService } from '../solicitud-access.service.js';
import { parseCambioDeEstado, parseCambioDeNotas } from './solicitud-estado.dto.js';
import { SolicitudEstadoService } from './solicitud-estado.service.js';

const numeroDe = (id: string) => (/^[1-9]\d{0,8}$/.test(id) ? Number(id) : 0);

// The state (HU-29, HU-30.2, HU-42) and the Notas (HU-31): the DBA who attends it or an administrador (access policy).
@Controller('solicitudes')
@Roles('trabajador', 'administrador')
export class SolicitudEstadoController {
  constructor(
    private readonly estados: SolicitudEstadoService,
    private readonly access: SolicitudAccessService,
    private readonly transaction: TransactionService,
  ) {}

  /** POST /api/solicitudes/12/estado `{ version, accion, motivo?, encargadoId? }` → `{ id, version }` */
  @Post(':id/estado')
  @HttpCode(200)
  cambiar(@CurrentUser() actor: SessionUser, @Param('id') id: string, @Body() body: unknown) {
    const numero = numeroDe(id);
    const datos = parseCambioDeEstado(body);
    return this.transaction.run(contextOf(actor), async (tx) => {
      const permiso = datos.accion === 'reabrir' ? 'reabrir' : 'cambiar_estado';
      await this.access.authorize(tx, actor, permiso, numero);
      return this.estados.cambiar(tx, actor, numero, datos);
    });
  }

  /** PUT /api/solicitudes/12/notas `{ version, notas }` → `{ id, version }` */
  @Put(':id/notas')
  notas(@CurrentUser() actor: SessionUser, @Param('id') id: string, @Body() body: unknown) {
    const numero = numeroDe(id);
    const datos = parseCambioDeNotas(body);
    return this.transaction.run(contextOf(actor), async (tx) => {
      await this.access.authorize(tx, actor, 'editar_notas', numero);
      return this.estados.notas(tx, actor.usuarioId, numero, datos);
    });
  }
}
