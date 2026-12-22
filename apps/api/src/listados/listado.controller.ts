import { Controller, Get, Param, Query } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.js';
import { Roles } from '../auth/decorators.js';
import { TOPE_EXPORTACION } from '@inventario/shared';
import { tablaInventario } from '../exportacion/filas.js';
import { archivoExportado, parseFormato, revisarTope } from '../exportacion/generar.js';
import type { SessionUser } from '../auth/session.service.js';
import { parseEntidad, parseListadoConsulta } from './listado.dto.js';
import { ListadoService } from './listado.service.js';

// The listings of the inventory (HU-16.1): the DBA and the administrador. The guard answers 403 to the programador
// before anything runs; they see the VM and the IP of their own services through other routes (D-97).
@Controller('listados')
@Roles('trabajador', 'administrador')
export class ListadoController {
  constructor(private readonly listados: ListadoService) {}

  /** GET /api/listados/ip/exportacion?formato=xlsx&estado=activo: every row of the filters (HU-35). */
  @Get(':entidad/exportacion')
  async export(
    @CurrentUser() actor: SessionUser,
    @Param('entidad') entidad: string,
    @Query() query: Record<string, unknown>,
  ) {
    const name = parseEntidad(entidad);
    const { formato, ...filtros } = query;
    const tipo = parseFormato(formato);
    const consulta = parseListadoConsulta(name, filtros);
    const { filas, total } = await this.listados.list(actor, name, consulta, TOPE_EXPORTACION);
    revisarTope(total);
    return archivoExportado(tipo, tablaInventario(name, filas));
  }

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
