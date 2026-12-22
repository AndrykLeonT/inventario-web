import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser } from '../../auth/current-user.js';
import { Roles } from '../../auth/decorators.js';
import type { SessionUser } from '../../auth/session.service.js';
import { parseDetalleParams } from '../detalle/detalle.dto.js';
import { parseRestaurarDto } from './eliminacion.dto.js';
import { EliminacionService } from './eliminacion.service.js';

// Delete and restore a record of the inventory (HU-15): the DBA and the administrador. The guard answers 403 to the
// programador before anything runs, and the database refuses them too (D-97).
@Controller('inventario')
@Roles('trabajador', 'administrador')
export class EliminacionController {
  constructor(private readonly eliminacion: EliminacionService) {}

  /** GET /api/inventario/ip/12/eliminacion → what is in the way and what will change */
  @Get(':entidad/:id/eliminacion')
  impacto(
    @CurrentUser() actor: SessionUser,
    @Param('entidad') entidad: string,
    @Param('id') id: string,
  ) {
    const params = parseDetalleParams(entidad, id);
    return this.eliminacion.impacto(actor, params.entidad, params.id);
  }

  /** DELETE /api/inventario/ip/12 → 200 `{ id }`. Nothing is removed: the record is marked. */
  @Delete(':entidad/:id')
  eliminar(
    @CurrentUser() actor: SessionUser,
    @Param('entidad') entidad: string,
    @Param('id') id: string,
  ) {
    const params = parseDetalleParams(entidad, id);
    return this.eliminacion.eliminar(actor, params.entidad, params.id);
  }

  /** POST /api/inventario/ip/12/restaurar  `{ "motivo": "…" }` → 200 `{ id }` */
  @Post(':entidad/:id/restaurar')
  @HttpCode(200)
  restaurar(
    @CurrentUser() actor: SessionUser,
    @Param('entidad') entidad: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const dto = parseRestaurarDto(entidad, id, body);
    return this.eliminacion.restaurar(actor, dto.entidad, dto.id, dto.motivo);
  }
}
