// Context that every database transaction starts with (D-97, HT-05.3).
//
// The database trusts what the transaction says about itself: SET LOCAL ROLE picks the privileges and
// set_config('app.*', ..., true) tells the triggers who writes and why (see db/02_triggers.sql and
// db/03_roles.sql). Everything is validated here, before anything is sent, because a SET LOCAL ROLE
// cannot take parameters and a wrong value must never reach the database.
import { accion_historial } from '../generated/prisma/enums.js';

/** PostgreSQL roles that app_api may assume (db/03_roles.sql). */
export const ROLES_BASE = ['rol_login', 'rol_programador', 'rol_dba', 'rol_administrador'] as const;
export type RolBase = (typeof ROLES_BASE)[number];

/** Roles of the user session (enum rol_usuario in the database). */
export type RolUsuario = 'programador' | 'trabajador' | 'administrador';

const ROL_BASE_DE: Record<RolUsuario, RolBase> = {
  programador: 'rol_programador',
  trabajador: 'rol_dba',
  administrador: 'rol_administrador',
};

/** Database role that corresponds to the role of a logged-in user. */
export function rolBaseDe(rol: RolUsuario): RolBase {
  const rolBase = ROL_BASE_DE[rol];
  if (!rolBase) throw new Error(`Unknown user role: ${String(rol)}`);
  return rolBase;
}

export interface TransactionContext {
  /** Role to assume. `rol_login` is only for authenticating (there is no user yet). */
  rol: RolBase;
  /** app.usuario_id: required for any write; the database rejects writes without it. */
  usuarioId?: number;
  /** app.solicitud_id: request the change belongs to. */
  solicitudId?: number;
  /** app.accion: forces the action of the history; if missing, the trigger deduces it. */
  accion?: accion_historial;
  /** app.nota: note or reason (required to restore). */
  nota?: string;
  /** app.cambio_id: uuid that groups the fields of one save (service and extension share it). */
  cambioId?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACCIONES: readonly string[] = Object.values(accion_historial);

function positiveInteger(name: string, value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return value;
}

/**
 * Checks the context and returns the session variables to set, as [name, value] pairs.
 * Throws before anything is sent to the database if something is not valid.
 */
export function validateContext(context: TransactionContext): [string, string][] {
  if (!ROLES_BASE.includes(context.rol)) {
    throw new Error(`Unknown database role: ${String(context.rol)}`);
  }
  const variables: [string, string][] = [];
  if (context.usuarioId !== undefined) {
    variables.push(['app.usuario_id', String(positiveInteger('usuarioId', context.usuarioId))]);
  }
  if (context.solicitudId !== undefined) {
    variables.push([
      'app.solicitud_id',
      String(positiveInteger('solicitudId', context.solicitudId)),
    ]);
  }
  if (context.accion !== undefined) {
    if (!ACCIONES.includes(context.accion)) {
      throw new Error(`Unknown action: ${String(context.accion)}`);
    }
    variables.push(['app.accion', context.accion]);
  }
  if (context.nota !== undefined) {
    if (typeof context.nota !== 'string') throw new Error('nota must be text.');
    variables.push(['app.nota', context.nota]);
  }
  if (context.cambioId !== undefined) {
    if (typeof context.cambioId !== 'string' || !UUID.test(context.cambioId)) {
      throw new Error('cambioId must be a uuid.');
    }
    variables.push(['app.cambio_id', context.cambioId.toLowerCase()]);
  }
  return variables;
}
