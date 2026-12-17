import { SetMetadata } from '@nestjs/common';
import type { Rol } from '@inventario/shared';

// Marks that the guards of HT-04.3 read. Every route needs a session unless it says otherwise: an
// endpoint added and forgotten stays closed, which is the cheap mistake.

export const IS_PUBLIC = 'auth:public';
export const ROLES_KEY = 'auth:roles';
export const ALLOW_PASSWORD_CHANGE = 'auth:allow-password-change';

/** No session needed (login, logout, health). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Only these roles; without it, any logged-in user. The database repeats the rule with its own roles (D-97). */
export const Roles = (...roles: Rol[]) => SetMetadata(ROLES_KEY, roles);

/**
 * Usable while the initial or temporary password is still to be changed. Everything else answers 403
 * `password_change_required` until it is changed (HU-04).
 */
export const AllowPasswordChange = () => SetMetadata(ALLOW_PASSWORD_CHANGE, true);
