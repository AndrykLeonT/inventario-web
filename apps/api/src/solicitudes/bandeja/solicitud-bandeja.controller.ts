import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '../../auth/current-user.js';
import { Roles } from '../../auth/decorators.js';
import type { SessionUser } from '../../auth/session.service.js';
import { SolicitudAccessService } from '../solicitud-access.service.js';
import { parseBandejaConsulta } from './solicitud-bandeja.dto.js';
import { SolicitudBandejaService } from './solicitud-bandeja.service.js';

// The tray of every solicitud (HU-26): only the administrador (matriz de reglas-de-negocio.md). Registered before the
// routes with `:id`, so that `bandeja` is not read as the number of a solicitud.
@Controller('solicitudes')
@Roles('administrador')
export class SolicitudBandejaController {
  constructor(
    private readonly bandeja: SolicitudBandejaService,
    private readonly access: SolicitudAccessService,
  ) {}

  /** GET /api/solicitudes/bandeja?estado=solicitado&proyecto=portal&pagina=2 */
  @Get('bandeja')
  list(@CurrentUser() actor: SessionUser, @Query() query: unknown) {
    return this.bandeja.list(actor, this.access.scope(actor).where, parseBandejaConsulta(query));
  }

  /** GET /api/solicitudes/bandeja/opciones: who can be chosen in the filters. */
  @Get('bandeja/opciones')
  opciones(@CurrentUser() actor: SessionUser) {
    return this.bandeja.opciones(actor);
  }
}
