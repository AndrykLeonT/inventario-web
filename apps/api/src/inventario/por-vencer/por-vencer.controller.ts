import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '../../auth/current-user.js';
import { Roles } from '../../auth/decorators.js';
import type { SessionUser } from '../../auth/session.service.js';
import { PorVencerService } from './por-vencer.service.js';

// «Servicios por vencer» (HT-10): the department; the programador does not see it.
@Controller('inventario')
@Roles('trabajador', 'administrador')
export class PorVencerController {
  constructor(private readonly porVencer: PorVencerService) {}

  /** GET /api/inventario/por-vencer */
  @Get('por-vencer')
  list(@CurrentUser() actor: SessionUser) {
    return this.porVencer.list(actor);
  }
}
