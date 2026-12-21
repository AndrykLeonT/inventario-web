import { Controller, Get, Param, Query } from '@nestjs/common';
import { CurrentUser } from '../../auth/current-user.js';
import { Roles } from '../../auth/decorators.js';
import type { SessionUser } from '../../auth/session.service.js';
import { parseHistorialParams } from './historial.dto.js';
import { HistorialService } from './historial.service.js';

// The history of a record of the inventory (HU-19): the DBA and the administrador. The guard answers 403 to the
// programador before anything runs; the database would refuse them the table anyway (D-97).
@Controller('inventario')
@Roles('trabajador', 'administrador')
export class HistorialController {
  constructor(private readonly historial: HistorialService) {}

  /** GET /api/inventario/ip/12/historial?pagina=2 */
  @Get(':entidad/:id/historial')
  get(
    @CurrentUser() actor: SessionUser,
    @Param('entidad') entidad: string,
    @Param('id') id: string,
    @Query() query: unknown,
  ) {
    const params = parseHistorialParams(entidad, id, query);
    return this.historial.get(actor, params.entidad, params.id, params.pagina);
  }
}
