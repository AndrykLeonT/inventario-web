import { Controller, Get, Query } from '@nestjs/common';
import type { Parecido, Sugerencia } from '@inventario/shared';
import { contextOf, CurrentUser } from '../auth/current-user.js';
import type { SessionUser } from '../auth/session.service.js';
import { parseSugerenciasQuery } from './sugerencias.dto.js';
import { SugerenciasService } from './sugerencias.service.js';

// Suggestions of the datalists and the warning of a similar record (HT-07, D-41). Any user with a session may ask;
// what each role may ask for is decided by the service (and, underneath, by the privileges of its database role).
@Controller('sugerencias')
export class SugerenciasController {
  constructor(private readonly service: SugerenciasService) {}

  /** GET /api/sugerencias?entidad=proyecto&q=sist&limite=8 */
  @Get()
  sugerir(@Query() query: unknown, @CurrentUser() user: SessionUser): Promise<Sugerencia[]> {
    return this.service.sugerir(contextOf(user), user.rol, parseSugerenciasQuery(query));
  }

  /** GET /api/sugerencias/parecido?entidad=proyecto&q=Sistema de beca */
  @Get('parecido')
  parecido(@Query() query: unknown, @CurrentUser() user: SessionUser): Promise<Parecido> {
    return this.service.parecido(contextOf(user), user.rol, parseSugerenciasQuery(query));
  }
}
