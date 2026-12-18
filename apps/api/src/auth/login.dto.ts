import { InputException } from '../errors/input.exception.js';

export interface LoginDto {
  usuario: string;
  contrasena: string;
}

// Generous limits: they only keep absurd input away from argon2 and the database (HT-24 adds the general
// validation of every entrance). `usuario` is varchar(50) in the database.
const MAX_USUARIO = 50;
const MAX_CONTRASENA = 200;

/** The body of POST /auth/login, or a 400 in Spanish. Nothing is trimmed: a password is taken as typed. */
export function parseLoginDto(body: unknown): LoginDto {
  const { usuario, contrasena } = (body ?? {}) as Record<string, unknown>;
  if (
    typeof usuario !== 'string' ||
    typeof contrasena !== 'string' ||
    usuario.trim() === '' ||
    contrasena === '' ||
    usuario.length > MAX_USUARIO ||
    contrasena.length > MAX_CONTRASENA
  ) {
    throw new InputException('Escribe tu usuario y tu contraseña.');
  }
  return { usuario: usuario.trim(), contrasena };
}
