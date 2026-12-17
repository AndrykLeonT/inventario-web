import { Body, Controller, Get, HttpCode, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { CurrentUser } from '../auth/current-user.js';
import { AllowPasswordChange } from '../auth/decorators.js';
import { readSessionToken } from '../auth/session-cookie.js';
import type { SessionUser } from '../auth/session.service.js';
import { parseChangePasswordDto, parseChangeUsernameDto } from './cuenta.dto.js';
import { CuentaService } from './cuenta.service.js';

// Mi cuenta (HU-04): the three roles, always about the person of the session. No route takes an id, so nobody can
// touch another account from here. Reading and changing the password work while the password is still the initial
// or temporary one (it is how that state ends); changing the name of user waits until it is changed.
@Controller('cuenta')
export class CuentaController {
  constructor(private readonly cuenta: CuentaService) {}

  @Get()
  @AllowPasswordChange()
  get(@CurrentUser() user: SessionUser) {
    return this.cuenta.get(user);
  }

  @Put('contrasena')
  @AllowPasswordChange()
  @HttpCode(204)
  async changePassword(
    @CurrentUser() user: SessionUser,
    @Req() request: Request,
    @Body() body: unknown,
  ): Promise<void> {
    const { actual, nueva } = parseChangePasswordDto(body);
    await this.cuenta.changePassword(user, readSessionToken(request), actual, nueva);
  }

  @Put('usuario')
  changeUsername(@CurrentUser() user: SessionUser, @Body() body: unknown) {
    return this.cuenta.changeUsername(user, parseChangeUsernameDto(body).usuario);
  }
}
