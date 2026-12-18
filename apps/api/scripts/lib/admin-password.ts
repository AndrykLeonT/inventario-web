// Sets the password of an administrator straight in the database (HT-18, D-105). It is the way in when nobody can
// sign in: the first installation (the seed creates the administrator without a valid password, db/04) or an
// administrator who lost the access (forgotten password, locked or deactivated account).
//
// It is a command-line tool, not a route: whoever runs it needs a shell on the server or in the container. It
// connects with DATABASE_URL (`app_api`, which has no privileges of its own, D-97), assumes `rol_administrador`
// for the change and `rol_login` to close the sessions, and signs as the administrator being recovered (the
// audit trigger refuses a write without a signer; the history never stores the hash).
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { hash } from '@node-rs/argon2';
import { validarContrasena } from '@inventario/shared';
import pg from 'pg';
import { ARGON2_OPTIONS } from '../../src/auth/auth.constants.ts';

/** The first administrator, the one that db/04 creates: id 1. A name can be changed, the id cannot. */
export const FIRST_ADMIN_ID = 1;

/** Said in the history of changes, next to the change. */
const HISTORY_NOTE = 'Recuperación de acceso desde la línea de comandos';

export interface SetAdminPasswordOptions {
  /** Name of user of the administrator; without it, the first administrator (id 1). */
  usuario?: string;
  contrasena: string;
}

export interface RecoveredAdmin {
  id: number;
  usuario: string;
  nombreCompleto: string;
}

/**
 * Defines the password of an administrator and leaves the account ready to use: the password has to be changed
 * at the next sign in, the account is active and not locked, and its open sessions are closed.
 * Throws an Error with a clear message if the password is weak, the user does not exist or is not an administrator.
 */
export async function setAdminPassword(
  url: string,
  { usuario, contrasena }: SetAdminPasswordOptions,
): Promise<RecoveredAdmin> {
  const weak = validarContrasena(contrasena);
  if (weak) throw new Error(weak);
  const hashed = await hash(contrasena, ARGON2_OPTIONS);

  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE rol_administrador');

    const { rows } = await client.query<{
      id: number;
      usuario: string;
      nombre_completo: string;
      rol: string;
    }>(
      usuario === undefined
        ? 'SELECT id, usuario, nombre_completo, rol FROM usuario WHERE id = $1'
        : 'SELECT id, usuario, nombre_completo, rol FROM usuario WHERE lower(usuario) = lower($1)',
      [usuario ?? FIRST_ADMIN_ID],
    );
    const target = rows[0];
    if (!target) {
      throw new Error(
        usuario === undefined
          ? `There is no user with id ${FIRST_ADMIN_ID} (was db/04_semilla.sql loaded?).`
          : `There is no user named "${usuario}".`,
      );
    }
    if (target.rol !== 'administrador') {
      throw new Error(
        `"${target.usuario}" is not an administrator. This tool only recovers administrators; ` +
          'an administrator resets the other passwords from Usuarios.',
      );
    }

    // The audit trigger needs who signs the change; the recovered administrator signs for themself, as in the seed.
    await client.query(
      `SELECT set_config('app.usuario_id', $1, true), set_config('app.nota', $2, true)`,
      [String(target.id), HISTORY_NOTE],
    );
    await client.query(
      `UPDATE usuario
          SET contrasena_hash = $1, debe_cambiar_contrasena = true, activo = true,
              intentos_fallidos = 0, bloqueado_hasta = NULL
        WHERE id = $2`,
      [hashed, target.id],
    );

    // Whoever had the old password must not keep a session. `sesion` belongs to the sign-in role.
    await client.query('RESET ROLE');
    await client.query('SET LOCAL ROLE rol_login');
    await client.query('DELETE FROM sesion WHERE usuario_id = $1', [target.id]);

    await client.query('COMMIT');
    return { id: target.id, usuario: target.usuario, nombreCompleto: target.nombre_completo };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

/** DATABASE_URL, from the environment or from the .env at the repository root (development). */
export function readAppUrl(): string {
  const envFile = fileURLToPath(new URL('../../../../.env', import.meta.url));
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const value = process.env.DATABASE_URL;
  if (!value) {
    throw new Error('Missing variable DATABASE_URL (check the .env at the repository root).');
  }
  const user = decodeURIComponent(new URL(value).username);
  if (user !== 'app_api') throw new Error('DATABASE_URL must use the app_api account.');
  return value;
}

export interface CliArgs {
  usuario?: string;
  help: boolean;
}

/** The arguments of the command: `--usuario <name>` (or `--usuario=<name>`) and `--help`. Never the password. */
export function parseCliArgs(argv: string[]): CliArgs {
  const args: CliArgs = { help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--usuario') {
      const value = argv[(i += 1)];
      if (!value || value.startsWith('--')) throw new Error('--usuario needs a name of user.');
      args.usuario = value;
    } else if (arg.startsWith('--usuario=')) {
      args.usuario = arg.slice('--usuario='.length);
      if (args.usuario === '') throw new Error('--usuario needs a name of user.');
    } else if (arg.startsWith('--pass') || arg.startsWith('--contrasena')) {
      throw new Error(
        'The password is never an argument (it would stay in the shell history): it is asked for.',
      );
    } else {
      throw new Error(`Unknown argument "${arg}". Use --help.`);
    }
  }
  return args;
}
