import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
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
  parseCreateUsuarioDto,
  parseResetPasswordDto,
  parseSetEstadoDto,
  parseUpdateUsuarioDto,
  parseUsuariosFilter,
} from './usuarios.dto.js';
import { UsuariosService } from './usuarios.service.js';

/** The id of the path: a positive whole number, or the same 404 as a user that does not exist. */
function parseId(value: string): number {
  if (!/^[1-9]\d{0,9}$/.test(value) || Number(value) > 2_147_483_647) {
    throw new NotFoundException('No se encontró ese usuario.');
  }
  return Number(value);
}

// Gestionar usuarios (HU-03): only the administrator. The guard answers 403 to the other roles before anything
// runs, and the database refuses them too (D-97).
@Controller('usuarios')
@Roles('administrador')
export class UsuariosController {
  constructor(private readonly usuarios: UsuariosService) {}

  @Get()
  list(@CurrentUser() actor: SessionUser, @Query() query: unknown) {
    return this.usuarios.list(actor, parseUsuariosFilter(query));
  }

  @Get(':id')
  get(@CurrentUser() actor: SessionUser, @Param('id') id: string) {
    return this.usuarios.get(actor, parseId(id));
  }

  @Post()
  create(@CurrentUser() actor: SessionUser, @Body() body: unknown) {
    return this.usuarios.create(actor, parseCreateUsuarioDto(body));
  }

  @Patch(':id')
  update(@CurrentUser() actor: SessionUser, @Param('id') id: string, @Body() body: unknown) {
    return this.usuarios.update(actor, parseId(id), parseUpdateUsuarioDto(body));
  }

  @Put(':id/contrasena')
  @HttpCode(204)
  async resetPassword(
    @CurrentUser() actor: SessionUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<void> {
    await this.usuarios.resetPassword(actor, parseId(id), parseResetPasswordDto(body).contrasena);
  }

  @Put(':id/estado')
  setEstado(@CurrentUser() actor: SessionUser, @Param('id') id: string, @Body() body: unknown) {
    const { activo, contrasenaAdministrador } = parseSetEstadoDto(body);
    return this.usuarios.setEstado(actor, parseId(id), activo, contrasenaAdministrador);
  }
}
