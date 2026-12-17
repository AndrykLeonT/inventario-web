import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Rol } from '@inventario/shared';
import type { AuthenticatedRequest } from './current-user.js';
import { ROLES_KEY } from './decorators.js';

// What the user may do (HT-04.3). It runs after AuthGuard: without @Roles any logged-in user passes; with
// it, only those roles. A public route has no user and no check. The message never says which role was needed.
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Rol[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles?.length) return true;
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!user || !roles.includes(user.rol)) throw new ForbiddenException();
    return true;
  }
}
