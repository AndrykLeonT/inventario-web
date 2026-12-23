import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '../../auth/current-user.js';
import { Roles } from '../../auth/decorators.js';
import type { SessionUser } from '../../auth/session.service.js';
import { IndicadoresService } from './indicadores.service.js';

// «Panel de indicadores» (HU-37): the department; the programador does not see it.
@Controller('inventario')
@Roles('trabajador', 'administrador')
export class IndicadoresController {
  constructor(private readonly indicadores: IndicadoresService) {}

  /** GET /api/inventario/indicadores */
  @Get('indicadores')
  obtener(@CurrentUser() actor: SessionUser) {
    return this.indicadores.obtener(actor);
  }
}
