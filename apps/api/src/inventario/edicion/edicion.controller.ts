import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { CurrentUser } from '../../auth/current-user.js';
import { Roles } from '../../auth/decorators.js';
import type { SessionUser } from '../../auth/session.service.js';
import { AltaService } from '../alta/alta.service.js';
import { parseEdicionDto, parseEdicionParams } from './edicion.dto.js';
import { EdicionService } from './edicion.service.js';

// Edit a record of the inventory (HU-49): the DBA and the administrador. The guard answers 403 to the programador
// before anything runs, and the database refuses them too (D-97).
@Controller('inventario')
@Roles('trabajador', 'administrador')
export class EdicionController {
  constructor(
    private readonly edicion: EdicionService,
    private readonly alta: AltaService,
  ) {}

  /** GET /api/inventario/ip/12/edicion → what the form starts with and when the record was last saved. */
  @Get(':entidad/:id/edicion')
  leer(
    @CurrentUser() actor: SessionUser,
    @Param('entidad') entidad: string,
    @Param('id') id: string,
  ) {
    const params = parseEdicionParams(entidad, id);
    return this.edicion.leer(actor, params.entidad, params.id);
  }

  /** PUT /api/inventario/ip/12 → 200 `{ id }`. The body is the one of the alta plus `actualizadoEn`. */
  @Put(':entidad/:id')
  guardar(
    @CurrentUser() actor: SessionUser,
    @Param('entidad') entidad: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const dto = parseEdicionDto(entidad, id, body);
    return this.alta.editar(actor, dto.id, dto.alta, dto.actualizadoEn);
  }
}
