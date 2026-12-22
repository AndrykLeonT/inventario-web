import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '../../auth/current-user.js';
import { Roles } from '../../auth/decorators.js';
import type { SessionUser } from '../../auth/session.service.js';
import { SolicitudAccessService } from '../solicitud-access.service.js';
import { SolicitudListadoService } from './solicitud-listado.service.js';

// "Mis solicitudes" (HU-22). The lists of the department come with H7, in their own tasks.
@Controller('solicitudes')
@Roles('programador')
export class SolicitudListadoController {
  constructor(
    private readonly listado: SolicitudListadoService,
    private readonly access: SolicitudAccessService,
  ) {}

  /** GET /api/solicitudes: the ones of who asks, the newest first. */
  @Get()
  list(@CurrentUser() actor: SessionUser) {
    return this.listado.list(actor, this.access.scope(actor).where);
  }
}
