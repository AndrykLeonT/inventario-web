import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.js';
import { Roles } from '../auth/decorators.js';
import type { SessionUser } from '../auth/session.service.js';
import {
  parseCatalogo,
  parseCreateValorDto,
  parseId,
  parseRenameValorDto,
  parseSetEstadoDto,
  parseValoresFilter,
} from './catalogos.dto.js';
import { CatalogosService } from './catalogos.service.js';

// Mantener catálogos (HT-11): the DBA and the administrador. The guard answers 403 to the programador before anything
// runs, and the database refuses them too: it gives them no write on the catalogs (D-97).
@Controller('catalogos')
@Roles('trabajador', 'administrador')
export class CatalogosController {
  constructor(private readonly catalogos: CatalogosService) {}

  /** GET /api/catalogos: the 13 catalogs, by group, with how many values each has. */
  @Get()
  resumen(@CurrentUser() actor: SessionUser) {
    return this.catalogos.resumen(actor);
  }

  /** GET /api/catalogos/area?buscar=sis&estado=activo&dependencia_id=3 */
  @Get(':catalogo')
  list(
    @CurrentUser() actor: SessionUser,
    @Param('catalogo') catalogo: string,
    @Query() query: unknown,
  ) {
    const name = parseCatalogo(catalogo);
    return this.catalogos.list(actor, name, parseValoresFilter(name, query));
  }

  @Post(':catalogo')
  create(
    @CurrentUser() actor: SessionUser,
    @Param('catalogo') catalogo: string,
    @Body() body: unknown,
  ) {
    const name = parseCatalogo(catalogo);
    return this.catalogos.create(actor, name, parseCreateValorDto(name, body));
  }

  @Patch(':catalogo/:id')
  rename(
    @CurrentUser() actor: SessionUser,
    @Param('catalogo') catalogo: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.catalogos.rename(
      actor,
      parseCatalogo(catalogo),
      parseId(id),
      parseRenameValorDto(body).nombre,
    );
  }

  @Put(':catalogo/:id/estado')
  setEstado(
    @CurrentUser() actor: SessionUser,
    @Param('catalogo') catalogo: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.catalogos.setEstado(
      actor,
      parseCatalogo(catalogo),
      parseId(id),
      parseSetEstadoDto(body).activo,
    );
  }

  @Delete(':catalogo/:id')
  @HttpCode(204)
  async remove(
    @CurrentUser() actor: SessionUser,
    @Param('catalogo') catalogo: string,
    @Param('id') id: string,
  ): Promise<void> {
    await this.catalogos.remove(actor, parseCatalogo(catalogo), parseId(id));
  }
}
