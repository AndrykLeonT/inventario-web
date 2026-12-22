import { Body, Controller, Post } from '@nestjs/common';
import { CurrentUser } from '../../auth/current-user.js';
import { Roles } from '../../auth/decorators.js';
import type { SessionUser } from '../../auth/session.service.js';
import { SolicitudAccessService } from '../solicitud-access.service.js';
import { parseNuevaSolicitud } from './solicitud-alta.dto.js';
import { SolicitudAltaService } from './solicitud-alta.service.js';

// Creating a solicitud (HU-21.1): only the programador. The guard answers 403 to the others before anything runs, the
// access policy says it again (HT-21) and the database refuses them too (D-97).
@Controller('solicitudes')
@Roles('programador')
export class SolicitudAltaController {
  constructor(
    private readonly alta: SolicitudAltaService,
    private readonly access: SolicitudAccessService,
  ) {}

  /** POST /api/solicitudes `{ datosGenerales, tarjetas }` → 201 `{ id, folio }` */
  @Post()
  crear(@CurrentUser() actor: SessionUser, @Body() body: unknown) {
    this.access.authorizeCreate(actor);
    return this.alta.crear(actor, parseNuevaSolicitud(body));
  }
}
