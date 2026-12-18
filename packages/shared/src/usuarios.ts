// Rules of the form of users that the web and the API apply the same way (HU-03, D-72, D-106). The password and
// the name of user follow the rules of Mi cuenta (cuenta.ts).
import { ROLES, type Rol } from './roles.js';

/** `usuario.nombre_completo` is varchar(150). */
export const NOMBRE_COMPLETO_MAX = 150;

/** The message of the full name if it is not valid, or null. The spaces around it do not count. */
export function validarNombreCompleto(nombre: string): string | null {
  const typed = nombre.trim();
  if (typed === '') return 'Escribe el nombre completo.';
  if (typed.length > NOMBRE_COMPLETO_MAX) {
    return `El nombre no puede tener más de ${NOMBRE_COMPLETO_MAX} caracteres.`;
  }
  return null;
}

export function esRol(valor: unknown): valor is Rol {
  return typeof valor === 'string' && (ROLES as readonly string[]).includes(valor);
}

/** The state filter of the list of users. */
export const ESTADOS_USUARIO = ['activo', 'inactivo'] as const;
export type EstadoUsuario = (typeof ESTADOS_USUARIO)[number];

/** A row of the list of users. Never the hash, the attempts or the lock. */
export interface UsuarioFila {
  id: number;
  nombreCompleto: string;
  usuario: string;
  rol: Rol;
  activo: boolean;
}
