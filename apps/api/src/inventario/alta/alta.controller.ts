import { Body, Controller, Param, Post } from '@nestjs/common';
import { CurrentUser } from '../../auth/current-user.js';
import { Roles } from '../../auth/decorators.js';
import type { SessionUser } from '../../auth/session.service.js';
import { parseOrigen } from '../../solicitudes/creacion/origen.dto.js';
import { parseAltaDto, parseAltaEntidad } from './alta.dto.js';
import { AltaService } from './alta.service.js';

// The alta of a record of the inventory (HU-07): the DBA and the administrador. The guard answers 403 to the
// programador before anything runs, and the database refuses them too: it gives them no write on the inventory (D-97).
@Controller('inventario')
@Roles('trabajador', 'administrador')
export class AltaController {
  constructor(private readonly alta: AltaService) {}

  /** POST /api/inventario/red  ·  POST /api/inventario/vlan → 201 `{ id }` */
  @Post(':entidad')
  crear(
    @CurrentUser() actor: SessionUser,
    @Param('entidad') entidad: string,
    @Body() body: unknown,
  ) {
    const tipo = parseAltaEntidad(entidad);
    return this.alta.crear(actor, parseAltaDto(tipo, body), parseOrigen(tipo, body));
  }
}
