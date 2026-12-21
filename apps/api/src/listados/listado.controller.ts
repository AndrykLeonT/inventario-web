import { Controller, Get, Param, Query } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.js';
import { Roles } from '../auth/decorators.js';
import type { SessionUser } from '../auth/session.service.js';
import { parseEntidad, parseListadoConsulta } from './listado.dto.js';
import { ListadoService } from './listado.service.js';

// The listings of the inventory (HU-16.1): the DBA and the administrador. The guard answers 403 to the programador
// before anything runs; they see the VM and the IP of their own services through other routes (D-97).
@Controller('listados')
@Roles('trabajador', 'administrador')
export class ListadoController {
  constructor(private readonly listados: ListadoService) {}

  /** GET /api/listados/ip?buscar=10.0&estado=activo&vlan_id=3&orden=direccion&dir=desc&pagina=2&tamano=25 */
  @Get(':entidad')
  list(
    @CurrentUser() actor: SessionUser,
    @Param('entidad') entidad: string,
    @Query() query: unknown,
  ) {
    const name = parseEntidad(entidad);
    return this.listados.list(actor, name, parseListadoConsulta(name, query));
  }
}
