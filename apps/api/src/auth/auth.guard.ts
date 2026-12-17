import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ALLOW_PASSWORD_CHANGE, IS_PUBLIC } from './decorators.js';
import type { AuthenticatedRequest } from './current-user.js';
import { PasswordChangeRequiredException } from './password-change-required.exception.js';
import { readSessionToken } from './session-cookie.js';
import { SessionService } from './session.service.js';

// Who is asking (HT-04.3). Global: every route is closed unless it is @Public(). One query validates and
// renews the session (SessionService.validate), and the user goes to `request.user`.
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC, targets)) return true;

    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest & { headers: { cookie?: string } }>();
    const user = await this.sessions.validate(readSessionToken(request));
    if (!user) throw new UnauthorizedException(); // the filter writes the message of HT-25

    // The initial or temporary password blocks everything but what is marked to work without changing it.
    if (
      user.debeCambiarContrasena &&
      !this.reflector.getAllAndOverride<boolean | undefined>(ALLOW_PASSWORD_CHANGE, targets)
    ) {
      throw new PasswordChangeRequiredException();
    }
    request.user = user;
    return true;
  }
}
