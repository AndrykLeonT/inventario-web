import { ForbiddenException } from '@nestjs/common';

/** 403 with its own code (`password_change_required`), so the web can take the person to change it. */
export class PasswordChangeRequiredException extends ForbiddenException {
  constructor() {
    super('Debes cambiar tu contraseña antes de continuar.');
  }
}
