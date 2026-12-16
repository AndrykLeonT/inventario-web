import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service.js';
import { parseLoginDto } from './login.dto.js';
import { clearSessionCookie, readSessionToken, setSessionCookie } from './session-cookie.js';

// POST /api/auth/login and /api/auth/logout (HT-04.2). Neither needs a session: the guard of HT-04.3
// protects everything else.
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Res({ passthrough: true }) response: Response) {
    const { usuario, contrasena } = parseLoginDto(body);
    const { token, usuario: who } = await this.auth.login(usuario, contrasena);
    setSessionCookie(response, token);
    return who;
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.auth.logout(readSessionToken(request));
    clearSessionCookie(response);
  }
}
