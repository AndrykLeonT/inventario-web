import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { LoginThrottle } from '../security/login-throttle.js';
import { AuthService, LOGIN_FAILED_MESSAGE } from './auth.service.js';
import { CurrentUser } from './current-user.js';
import { AllowPasswordChange, Public } from './decorators.js';
import { parseLoginDto } from './login.dto.js';
import { clearSessionCookie, readSessionToken, setSessionCookie } from './session-cookie.js';
import type { SessionUser } from './session.service.js';

// POST /api/auth/login and /api/auth/logout (HT-04.2), which need no session, and GET /api/auth/me (HT-04.3):
// who the session belongs to, for the web when it loads. The guard protects everything else.
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly throttle: LoginThrottle,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() body: unknown,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { usuario, contrasena } = parseLoginDto(body);
    // Too many failures from this address (HT-24): not even the right password is tried, or the limit would be no limit.
    // The answer is the generic one of the login, so it says nothing about any account.
    const ip = request.ip ?? 'unknown';
    if (this.throttle.isBlocked(ip)) {
      throw new HttpException(LOGIN_FAILED_MESSAGE, HttpStatus.TOO_MANY_REQUESTS);
    }
    try {
      const { token, usuario: who } = await this.auth.login(usuario, contrasena);
      setSessionCookie(response, token);
      return who;
    } catch (error) {
      // Only a wrong password counts; a failure of the server is not the person's.
      if (error instanceof UnauthorizedException) this.throttle.recordFailure(ip);
      throw error;
    }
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
