import {
  CONTRASENA_MAX,
  ESTADOS_USUARIO,
  NOMBRE_COMPLETO_MAX,
  USUARIO_MAX,
  esRol,
  validarContrasena,
  validarNombreCompleto,
  validarNombreUsuario,
  type EstadoUsuario,
  type Rol,
} from '@inventario/shared';
import { FieldsException } from '../errors/fields.exception.js';

const INVALID = 'Hay datos que no son válidos.';
const ROL_MESSAGE = 'Elige un rol.';
const ADMIN_PASSWORD_MESSAGE = 'Escribe la contraseña de ese administrador.';

function fail(fields: Record<string, string>): never {
  throw new FieldsException(400, 'invalid_request', INVALID, fields);
}

function record(body: unknown): Record<string, unknown> {
  return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
}

/** A text of a form: only strings, and with a ceiling before it is trimmed so a huge text is not worked on. */
function text(value: unknown, ceiling: number): string | undefined {
  return typeof value === 'string' && value.length <= ceiling * 2 ? value.trim() : undefined;
}

/** The password of the administrator that is deactivated or demoted: it is checked, never trimmed or stored. */
function adminPassword(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' && value.length <= CONTRASENA_MAX
    ? value
    : undefined;
}

/** The message of a full name that is not valid. `typed` is the trimmed text, or undefined if it was not a text or was huge. */
function nameProblem(given: unknown, typed: string | undefined): string | null {
  if (typeof given !== 'string') return 'Escribe el nombre completo.';
  return validarNombreCompleto(typed ?? 'x'.repeat(NOMBRE_COMPLETO_MAX + 1));
}

export interface UsuariosFilter {
  buscar?: string;
  rol?: Rol;
  estado?: EstadoUsuario;
}

/** The query of GET /usuarios. A value that is not valid is a 400, not an empty list that hides the mistake. */
export function parseUsuariosFilter(query: unknown): UsuariosFilter {
  const { buscar, rol, estado } = record(query);
  const filter: UsuariosFilter = {};
  const fields: Record<string, string> = {};
  if (buscar !== undefined && buscar !== '') {
    const typed = text(buscar, 100);
    if (typed === undefined) fields.buscar = 'La búsqueda es demasiado larga.';
    else if (typed !== '') filter.buscar = typed;
  }
  if (rol !== undefined && rol !== '') {
    if (esRol(rol)) filter.rol = rol;
    else fields.rol = ROL_MESSAGE;
  }
  if (estado !== undefined && estado !== '') {
    if ((ESTADOS_USUARIO as readonly unknown[]).includes(estado)) {
      filter.estado = estado as EstadoUsuario;
    } else fields.estado = 'Elige activo o inactivo.';
  }
  if (Object.keys(fields).length > 0) fail(fields);
  return filter;
}

export interface CreateUsuarioDto {
  nombreCompleto: string;
  usuario: string;
  rol: Rol;
  contrasena: string;
}

/** The body of POST /usuarios, with the message of each field that is wrong. */
export function parseCreateUsuarioDto(body: unknown): CreateUsuarioDto {
  const { nombreCompleto, usuario, rol, contrasena } = record(body);
  const fields: Record<string, string> = {};

  const nombre = text(nombreCompleto, NOMBRE_COMPLETO_MAX);
  const nombreProblem = nameProblem(nombreCompleto, nombre);
  if (nombreProblem) fields.nombreCompleto = nombreProblem;

  const name = text(usuario, USUARIO_MAX);
  const usuarioProblem =
    typeof usuario === 'string'
      ? validarNombreUsuario(name ?? 'x'.repeat(USUARIO_MAX + 1))
      : 'Escribe el nombre de usuario.';
  if (usuarioProblem) fields.usuario = usuarioProblem;

  if (!esRol(rol)) fields.rol = ROL_MESSAGE;

  if (typeof contrasena !== 'string' || contrasena === '') {
    fields.contrasena = 'Define la contraseña inicial.';
  } else {
    const problem = validarContrasena(contrasena);
    if (problem) fields.contrasena = problem;
  }

  if (Object.keys(fields).length > 0) fail(fields);
  return {
    nombreCompleto: nombre!,
    usuario: name!,
    rol: rol as Rol,
    contrasena: contrasena as string,
  };
}

export interface UpdateUsuarioDto {
  nombreCompleto?: string;
  rol?: Rol;
  contrasenaAdministrador?: string;
}

/** The body of PATCH /usuarios/:id: the name and the role. The name of user is not here (D-82): each person changes theirs. */
export function parseUpdateUsuarioDto(body: unknown): UpdateUsuarioDto {
  const given = record(body);
  const fields: Record<string, string> = {};
  const dto: UpdateUsuarioDto = {};

  if (given.nombreCompleto !== undefined) {
    const nombre = text(given.nombreCompleto, NOMBRE_COMPLETO_MAX);
    const problem = nameProblem(given.nombreCompleto, nombre);
    if (problem) fields.nombreCompleto = problem;
    else dto.nombreCompleto = nombre;
  }
  if (given.rol !== undefined) {
    if (esRol(given.rol)) dto.rol = given.rol;
    else fields.rol = ROL_MESSAGE;
  }
  if (given.contrasenaAdministrador !== undefined) {
    dto.contrasenaAdministrador = adminPassword(given.contrasenaAdministrador);
    if (dto.contrasenaAdministrador === undefined) {
      fields.contrasenaAdministrador = ADMIN_PASSWORD_MESSAGE;
    }
  }
  if (Object.keys(fields).length > 0) fail(fields);
  if (dto.nombreCompleto === undefined && dto.rol === undefined) {
    fail({ nombreCompleto: 'No hay nada que cambiar.' });
  }
  return dto;
}

/** The body of PUT /usuarios/:id/contrasena: the temporary password. */
export function parseResetPasswordDto(body: unknown): { contrasena: string } {
  const { contrasena } = record(body);
  if (typeof contrasena !== 'string' || contrasena === '') {
    fail({ contrasena: 'Define la contraseña temporal.' });
  }
  const problem = validarContrasena(contrasena as string);
  if (problem) fail({ contrasena: problem });
  return { contrasena: contrasena as string };
}

export interface SetEstadoDto {
  activo: boolean;
  contrasenaAdministrador?: string;
}

/** The body of PUT /usuarios/:id/estado. */
export function parseSetEstadoDto(body: unknown): SetEstadoDto {
  const { activo, contrasenaAdministrador } = record(body);
  if (typeof activo !== 'boolean') fail({ activo: 'Indica si la cuenta queda activa o inactiva.' });
  const dto: SetEstadoDto = { activo: activo as boolean };
  if (contrasenaAdministrador !== undefined) {
    dto.contrasenaAdministrador = adminPassword(contrasenaAdministrador);
    if (dto.contrasenaAdministrador === undefined) {
      fail({ contrasenaAdministrador: ADMIN_PASSWORD_MESSAGE });
    }
  }
  return dto;
}
