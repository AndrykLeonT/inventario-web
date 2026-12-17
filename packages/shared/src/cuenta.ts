// Rules of the account that the web and the API apply the same way (HU-04): the web marks the requirements while
// the person types, the API checks them again. The texts are the ones the person reads.

/** The password (HU-04): at least 10 characters, one letter, one number. The maximum is the one of the login. */
export const CONTRASENA_MIN = 10;
export const CONTRASENA_MAX = 200;

/** The name of the user (`usuario.usuario` is varchar(50), unique without regard to case). */
export const USUARIO_MIN = 3;
export const USUARIO_MAX = 50;

export interface RequisitoContrasena {
  id: 'longitud' | 'letra' | 'numero';
  etiqueta: string;
  cumple: boolean;
}

/** The requirements of a password and whether `contrasena` meets each one ("Requisitos mínimos" of the design). */
export function requisitosContrasena(contrasena: string): RequisitoContrasena[] {
  return [
    {
      id: 'longitud',
      etiqueta: `Al menos ${CONTRASENA_MIN} caracteres`,
      cumple: contrasena.length >= CONTRASENA_MIN,
    },
    { id: 'letra', etiqueta: 'Al menos una letra', cumple: /\p{L}/u.test(contrasena) },
    { id: 'numero', etiqueta: 'Al menos un número', cumple: /\d/.test(contrasena) },
  ];
}

/** The message of the first requirement that a new password does not meet, or null if it meets them all. */
export function validarContrasena(contrasena: string): string | null {
  if (contrasena.length > CONTRASENA_MAX) {
    return `La contraseña no puede tener más de ${CONTRASENA_MAX} caracteres.`;
  }
  const [longitud, letra, numero] = requisitosContrasena(contrasena);
  if (!longitud!.cumple) return `La contraseña debe tener al menos ${CONTRASENA_MIN} caracteres.`;
  if (!letra!.cumple) return 'La contraseña debe incluir al menos una letra.';
  if (!numero!.cumple) return 'La contraseña debe incluir al menos un número.';
  return null;
}

const FORMATO_USUARIO = /^[A-Za-z0-9._-]+$/;

/** The message of what is wrong with a name of user (already without the spaces around it), or null if it is valid. */
export function validarNombreUsuario(usuario: string): string | null {
  if (usuario === '') return 'Escribe tu nombre de usuario.';
  if (usuario.length < USUARIO_MIN || usuario.length > USUARIO_MAX) {
    return `El nombre de usuario debe tener entre ${USUARIO_MIN} y ${USUARIO_MAX} caracteres.`;
  }
  if (!FORMATO_USUARIO.test(usuario)) {
    return 'Solo puede tener letras (sin acentos), números, punto, guion y guion bajo.';
  }
  return null;
}
