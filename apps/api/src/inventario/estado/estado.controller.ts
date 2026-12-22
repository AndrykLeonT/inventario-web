import { Body, Controller, Param, Patch } from '@nestjs/common';
import { CurrentUser } from '../../auth/current-user.js';
import { Roles } from '../../auth/decorators.js';
import type { SessionUser } from '../../auth/session.service.js';
import { parseEstadoDto } from './estado.dto.js';
import { EstadoService } from './estado.service.js';

// Activate or inactivate a record of the inventory (HU-45): the DBA and the administrador. The guard answers 403 to the
// programador before anything runs, and the database refuses them too (D-97).
@Controller('inventario')
@Roles('trabajador', 'administrador')
export class EstadoController {
  constructor(private readonly estado: EstadoService) {}

  /** PATCH /api/inventario/ip/12/estado  `{ "activo": false }` → 200 `{ id, estado }` */
  @Patch(':entidad/:id/estado')
  cambiar(
    @CurrentUser() actor: SessionUser,
    @Param('entidad') entidad: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const dto = parseEstadoDto(entidad, id, body);
    return this.estado.cambiar(actor, dto.entidad, dto.id, dto.activo);
  }
}
