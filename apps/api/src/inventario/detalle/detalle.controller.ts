import { Controller, Get, Param } from '@nestjs/common';
import { CurrentUser } from '../../auth/current-user.js';
import { Roles } from '../../auth/decorators.js';
import type { SessionUser } from '../../auth/session.service.js';
import { parseDetalleParams } from './detalle.dto.js';
import { DetalleService } from './detalle.service.js';

// The detail of a record of the inventory (HU-17): the DBA and the administrador. The guard answers 403 to the
// programador before anything runs; the database would refuse them the tables anyway (D-97).
@Controller('inventario')
@Roles('trabajador', 'administrador')
export class DetalleController {
  constructor(private readonly detalle: DetalleService) {}

  /** GET /api/inventario/ip/12 */
  @Get(':entidad/:id')
  get(
    @CurrentUser() actor: SessionUser,
    @Param('entidad') entidad: string,
    @Param('id') id: string,
  ) {
    const params = parseDetalleParams(entidad, id);
    return this.detalle.get(actor, params.entidad, params.id);
  }
}
