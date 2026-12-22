import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '../../auth/current-user.js';
import { Roles } from '../../auth/decorators.js';
import type { SessionUser } from '../../auth/session.service.js';
import { SolicitudAccessService } from '../solicitud-access.service.js';
import { parseBandejaConsulta } from './solicitud-bandeja.dto.js';
import { SolicitudBandejaService } from './solicitud-bandeja.service.js';

// The archive of the finished and cancelled ones (HU-33, D-149): the DBA theirs, the administrador all (`scope`). The
// programador has them in «Mis solicitudes».
@Controller('solicitudes')
@Roles('trabajador', 'administrador')
export class SolicitudArchivoController {
  constructor(
    private readonly bandeja: SolicitudBandejaService,
    private readonly access: SolicitudAccessService,
  ) {}

  /** GET /api/solicitudes/archivo?estado=cancelado&desde=2026-01-01 */
  @Get('archivo')
  list(@CurrentUser() actor: SessionUser, @Query() query: unknown) {
    const consulta = parseBandejaConsulta(query);
    return this.bandeja.list(actor, this.access.scope(actor).where, consulta, true);
  }

  /** GET /api/solicitudes/archivo/opciones: who can be chosen in the filters. */
  @Get('archivo/opciones')
  opciones(@CurrentUser() actor: SessionUser) {
    const { where } = this.access.scope(actor);
    return this.bandeja.opciones(actor, {
      AND: [where, { estado: { in: ['finalizado', 'cancelado'] } }],
    });
  }
}
