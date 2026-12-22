import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '../../auth/current-user.js';
import { Roles } from '../../auth/decorators.js';
import type { SessionUser } from '../../auth/session.service.js';
import { SolicitudAccessService } from '../solicitud-access.service.js';
import { SolicitudCatalogosService } from './solicitud-catalogos.service.js';

// What the programador chooses from in a new solicitud (HU-21.2). Only they create them.
@Controller('solicitudes')
@Roles('programador')
export class SolicitudCatalogosController {
  constructor(
    private readonly catalogos: SolicitudCatalogosService,
    private readonly access: SolicitudAccessService,
  ) {}

  /** GET /api/solicitudes/catalogos */
  @Get('catalogos')
  get(@CurrentUser() actor: SessionUser) {
    this.access.authorizeCreate(actor);
    return this.catalogos.get(actor);
  }
}
