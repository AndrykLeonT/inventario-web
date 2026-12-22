import { Controller, ForbiddenException, Get, Param } from '@nestjs/common';
import { contextOf, CurrentUser } from '../../auth/current-user.js';
import { Roles } from '../../auth/decorators.js';
import type { SessionUser } from '../../auth/session.service.js';
import { TransactionService } from '../../prisma/transaction.service.js';
import { SolicitudAccessService } from '../solicitud-access.service.js';
import { SolicitudAsignadasService } from './solicitud-asignadas.service.js';
import { SolicitudAtencionService } from './solicitud-atencion.service.js';

// Who attends: my assignments (HU-28) and the detail of a solicitud (HU-54). A DBA also reads someone else's, only if
// something was created for it (that is where the link is, HU-52), without actions, Notas nor history.
@Controller('solicitudes')
@Roles('trabajador', 'administrador')
export class SolicitudAtencionController {
  constructor(
    private readonly asignadas: SolicitudAsignadasService,
    private readonly atencion: SolicitudAtencionService,
    private readonly access: SolicitudAccessService,
    private readonly transaction: TransactionService,
  ) {}

  /** GET /api/solicitudes/asignadas: the open ones that I attend. */
  @Get('asignadas')
  list(@CurrentUser() actor: SessionUser) {
    return this.asignadas.list(actor, this.access.scope(actor).where);
  }

  /** GET /api/solicitudes/12/atencion */
  @Get(':id/atencion')
  get(@CurrentUser() actor: SessionUser, @Param('id') id: string) {
    const numero = /^[1-9]\d{0,8}$/.test(id) ? Number(id) : 0;
    return this.transaction.run(contextOf(actor), async (tx) => {
      const solicitud = await this.access.authorize(tx, actor, 'ver', numero);
      const ajena = actor.rol === 'trabajador' && solicitud.asignadoAId !== actor.usuarioId;
      if (ajena) {
        const creado = await tx.solicitud.findFirst({
          where: {
            id: numero,
            OR: [
              { proyecto_proyecto_solicitud_origen_idTosolicitud: { some: {} } },
              { elemento_solicitado: { some: { servicio_id: { not: null } } } },
            ],
          },
          select: { id: true },
        });
        if (!creado) {
          throw new ForbiddenException('Solo puedes abrir las solicitudes que tienes asignadas.');
        }
      }
      return this.atencion.get(tx, numero, ajena);
    });
  }
}
