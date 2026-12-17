import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service.js';
import { CurrentUser } from './current-user.js';
import { AllowPasswordChange, Public } from './decorators.js';
import { parseLoginDto } from './login.dto.js';
import { clearSessionCookie, readSessionToken, setSessionCookie } from './session-cookie.js';
import type { SessionUser } from './session.service.js';

// POST /api/auth/login and /api/auth/logout (HT-04.2), which need no session, and GET /api/auth/me (HT-04.3):
// who the session belongs to, for the web when it loads. The guard protects everything else.
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Res({ passthrough: true }) response: Response) {
    const { usuario, contrasena } = parseLoginDto(body);
    const { token, usuario: who } = await this.auth.login(usuario, contrasena);
    setSessionCookie(response, token);
    return who;
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.auth.logout(readSessionToken(request));
    clearSessionCookie(response);
  }

  /** Who is logged in. It works while the password is still to be changed: the web needs it to say so. */
  @Get('me')
  @AllowPasswordChange()
  me(@CurrentUser() user: SessionUser) {
    return {
      id: user.usuarioId,
      nombreCompleto: user.nombreCompleto,
      rol: user.rol,
      debeCambiarContrasena: user.debeCambiarContrasena,
    };
  }
}
