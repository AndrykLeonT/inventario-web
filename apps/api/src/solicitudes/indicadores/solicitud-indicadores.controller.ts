import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '../../auth/current-user.js';
import { Roles } from '../../auth/decorators.js';
import type { SessionUser } from '../../auth/session.service.js';
import { SolicitudAccessService } from '../solicitud-access.service.js';
import { SolicitudIndicadoresService } from './solicitud-indicadores.service.js';

// The card «Solicitudes» of the panel (HU-41): only the administrador. The database lets the DBA read every solicitud
// (to consult the ones of others), so this restriction is only here.
@Controller('solicitudes')
@Roles('administrador')
export class SolicitudIndicadoresController {
  constructor(
    private readonly indicadores: SolicitudIndicadoresService,
    private readonly access: SolicitudAccessService,
  ) {}

  /** GET /api/solicitudes/indicadores */
  @Get('indicadores')
  obtener(@CurrentUser() actor: SessionUser) {
    return this.indicadores.obtener(actor, this.access.scope(actor).where);
  }
}
