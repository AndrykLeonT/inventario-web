import {
  CONTRASENA_MAX,
  USUARIO_MAX,
  validarContrasena,
  validarNombreUsuario,
} from '@inventario/shared';
import { FieldsException } from '../errors/fields.exception.js';

const INVALID = 'Hay datos que no son válidos.';

export interface ChangePasswordDto {
  actual: string;
  nueva: string;
}

/** The body of PUT /cuenta/contrasena, or a 400 with the message of each field. Nothing is trimmed. */
export function parseChangePasswordDto(body: unknown): ChangePasswordDto {
  const { actual, nueva } = (body ?? {}) as Record<string, unknown>;
  const fields: Record<string, string> = {};
  if (typeof actual !== 'string' || actual === '' || actual.length > CONTRASENA_MAX) {
    fields.actual = 'Escribe tu contraseña actual.';
  }
  if (typeof nueva !== 'string' || nueva === '') {
    fields.nueva = 'Escribe la nueva contraseña.';
  } else {
    const problem = validarContrasena(nueva);
    if (problem) fields.nueva = problem;
  }
  if (Object.keys(fields).length > 0)
    throw new FieldsException(400, 'invalid_request', INVALID, fields);
  return { actual: actual as string, nueva: nueva as string };
}

/** The body of PUT /cuenta/usuario, or a 400 with the message of the field. The spaces around it are removed. */
export function parseChangeUsernameDto(body: unknown): { usuario: string } {
  const { usuario } = (body ?? {}) as Record<string, unknown>;
  const typed =
    typeof usuario === 'string' && usuario.length <= USUARIO_MAX * 2 ? usuario.trim() : '';
  const problem =
    typeof usuario === 'string' ? validarNombreUsuario(typed) : 'Escribe tu nombre de usuario.';
  if (problem) throw new FieldsException(400, 'invalid_request', INVALID, { usuario: problem });
  return { usuario: typed };
}
