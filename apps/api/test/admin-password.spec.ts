// Recovering the access of an administrator from the command line (HT-18): the logic that the script uses, run on
// the test database with the real `app_api` account, and the login of the application afterwards (real HTTP).
// The users are committed (utils/committed.ts) because the script and the application use their own connections.
import type { INestApplication } from '@nestjs/common';
import { Readable } from 'node:stream';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOGIN_MAX_ATTEMPTS, SESSION_COOKIE } from '../src/auth/auth.constants.js';
import { FIRST_ADMIN_ID, parseCliArgs, setAdminPassword } from '../scripts/lib/admin-password.ts';
import { readFirstLine } from '../scripts/lib/prompt.ts';
import { TEST_DATABASE, databaseUrl, readConnection } from '../scripts/lib/create-database.ts';
import { makeUser, startApp, TEST_PASSWORD, type TestUser } from './utils/auth-app.ts';
import { removeCommitted } from './utils/committed.ts';
import { closeDatabase, database } from './utils/transaction.ts';

const RECOVERED = 'Recuperada-2026-ok';
const appUrl = databaseUrl(readConnection().appUrl, TEST_DATABASE);

let app: INestApplication;
let base: string;
const users: Record<string, TestUser> = {};

beforeAll(async () => {
  const withPassword = { withPassword: true };
  for (const key of [
    'normal',
    'perdida',
    'bloqueada',
    'inactiva',
    'semilla',
    'sesiones',
    'historial',
  ]) {
    users[key] = await makeUser(`a.${key}`, 'administrador', withPassword);
  }
  users.dba = await makeUser('a.dba', 'trabajador', withPassword);
  users.programador = await makeUser('a.programador', 'programador', withPassword);
  ({ app, base } = await startApp());
});

afterAll(async () => {
  await app?.close();
  await database.run({ rol: 'rol_login' }, (tx) =>
    tx.sesion.deleteMany({ where: { usuario_id: { in: Object.values(users).map((u) => u.id) } } }),
  );
  await removeCommitted().finally(closeDatabase);
});

const JSON_HEADERS = { 'content-type': 'application/json' };
async function login(usuario: string, contrasena: string) {
  const response = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ usuario, contrasena }),
  });
  const cookie = response.headers.getSetCookie()[0] ?? '';
  const token = new RegExp(`^${SESSION_COOKIE}=([A-Za-z0-9_-]{43});`).exec(cookie)?.[1];
  return {
    status: response.status,
    body: (await response.json()) as Record<string, unknown>,
    token,
  };
}
const meStatus = async (token: string) =>
  (await fetch(`${base}/api/auth/me`, { headers: { cookie: `${SESSION_COOKIE}=${token}` } }))
    .status;

const rowOf = (id: number) =>
  database.run({ rol: 'rol_login' }, (tx) =>
    tx.usuario.findUniqueOrThrow({
      where: { id },
      select: {
        activo: true,
        debe_cambiar_contrasena: true,
        intentos_fallidos: true,
        bloqueado_hasta: true,
        contrasena_hash: true,
      },
    }),
  );

describe('setAdminPassword', () => {
  it('defines the password: the administrator can sign in with it and must change it', async () => {
    const admin = await setAdminPassword(appUrl, {
      usuario: users.perdida!.usuario,
      contrasena: RECOVERED,
    });
    expect(admin).toMatchObject({ id: users.perdida!.id, usuario: users.perdida!.usuario });

    expect((await login(users.perdida!.usuario, TEST_PASSWORD)).status).toBe(401); // the old one is gone
    const answer = await login(users.perdida!.usuario, RECOVERED);
    expect(answer.status).toBe(200);
    expect(answer.body).toMatchObject({ rol: 'administrador', debeCambiarContrasena: true });
  });

  it('finds the user without regard to case', async () => {
    const admin = await setAdminPassword(appUrl, {
      usuario: users.normal!.usuario.toUpperCase(),
      contrasena: RECOVERED,
    });
    expect(admin.id).toBe(users.normal!.id);
  });

  it('reactivates a deactivated account and clears the lock and the failed attempts', async () => {
    await database.run({ rol: 'rol_administrador', usuarioId: 1 }, (tx) =>
      tx.usuario.update({
        where: { id: users.inactiva!.id },
        data: { activo: false },
        select: { id: true },
      }),
    );
    for (let i = 0; i < LOGIN_MAX_ATTEMPTS; i += 1)
      await login(users.bloqueada!.usuario, 'Mala-clave-123');
    expect((await rowOf(users.bloqueada!.id)).bloqueado_hasta).not.toBeNull();
    expect((await login(users.inactiva!.usuario, TEST_PASSWORD)).status).toBe(401);

    await setAdminPassword(appUrl, { usuario: users.inactiva!.usuario, contrasena: RECOVERED });
    await setAdminPassword(appUrl, { usuario: users.bloqueada!.usuario, contrasena: RECOVERED });

    expect(await rowOf(users.inactiva!.id)).toMatchObject({ activo: true });
    expect(await rowOf(users.bloqueada!.id)).toMatchObject({
      intentos_fallidos: 0,
      bloqueado_hasta: null,
    });
    expect((await login(users.inactiva!.usuario, RECOVERED)).status).toBe(200);
    expect((await login(users.bloqueada!.usuario, RECOVERED)).status).toBe(200);
  });

  it('closes the open sessions of that account and no one else', async () => {
    const mine = (await login(users.sesiones!.usuario, TEST_PASSWORD)).token!;
    const other = (await login(users.dba!.usuario, TEST_PASSWORD)).token!;
    expect(await meStatus(mine)).toBe(200);

    await setAdminPassword(appUrl, { usuario: users.sesiones!.usuario, contrasena: RECOVERED });

    expect(await meStatus(mine)).toBe(401);
    expect(await meStatus(other)).toBe(200);
  });

  it('works from the account that the seed leaves, with a hash that matches nothing', async () => {
    await database.run({ rol: 'rol_administrador', usuarioId: 1 }, (tx) =>
      tx.usuario.update({
        where: { id: users.semilla!.id },
        data: { contrasena_hash: '!sin-contrasena-definir-con-HT-18' },
        select: { id: true },
      }),
    );
    expect((await login(users.semilla!.usuario, TEST_PASSWORD)).status).toBe(401);

    await setAdminPassword(appUrl, { usuario: users.semilla!.usuario, contrasena: RECOVERED });
    expect((await rowOf(users.semilla!.id)).contrasena_hash).toMatch(/^\$argon2id\$/);
    expect((await login(users.semilla!.usuario, RECOVERED)).status).toBe(200);
  });

  it('without a name it recovers the first administrator (id 1), and it can be undone', async () => {
    const admin = pgAdmin();
    await admin.connect();
    const before = (
      await admin.query<{ contrasena_hash: string; debe_cambiar_contrasena: boolean }>(
        'SELECT contrasena_hash, debe_cambiar_contrasena FROM usuario WHERE id = $1',
        [FIRST_ADMIN_ID],
      )
    ).rows[0]!;
    try {
      const recovered = await setAdminPassword(appUrl, { contrasena: RECOVERED });
      expect(recovered.id).toBe(FIRST_ADMIN_ID);
      expect((await login(recovered.usuario, RECOVERED)).body).toMatchObject({
        debeCambiarContrasena: true,
      });
    } finally {
      // The test database must keep the administrator as the seed leaves it (other specs sign as id 1).
      await admin.query(
        `BEGIN; SELECT set_config('app.usuario_id', '1', true);
         UPDATE usuario SET contrasena_hash = $1, debe_cambiar_contrasena = $2 WHERE id = 1; COMMIT`
          .replace(/\$1/g, pg.escapeLiteral(before.contrasena_hash))
          .replace(/\$2/g, String(before.debe_cambiar_contrasena)),
      );
      await admin.end();
    }
  });

  it('leaves the history signed by the recovered administrator, without the password or the hash', async () => {
    await setAdminPassword(appUrl, { usuario: users.historial!.usuario, contrasena: RECOVERED });
    const admin = pgAdmin();
    await admin.connect();
    try {
      const { rows } = await admin.query<{
        campo: string;
        usuario_id: number;
        nota: string | null;
      }>(
        `SELECT campo, usuario_id, nota FROM historial_cambios WHERE tabla = 'usuario' AND registro_id = $1`,
        [users.historial!.id],
      );
      // The creation of the test user is signed by the administrator that made it; the recovery, by the user itself.
      const recovery = rows.filter((r) => r.nota?.includes('Recuperación de acceso'));
      expect(recovery.length).toBeGreaterThan(0);
      expect(recovery.every((r) => r.usuario_id === users.historial!.id)).toBe(true);
      expect(JSON.stringify(rows)).not.toMatch(/argon2|contrasena_hash/);
      expect(JSON.stringify(rows)).not.toContain(RECOVERED);
    } finally {
      await admin.end();
    }
  });

  it('refuses a weak password before touching anything', async () => {
    const before = (await rowOf(users.dba!.id)).contrasena_hash;
    await expect(
      setAdminPassword(appUrl, { usuario: users.normal!.usuario, contrasena: 'corta1' }),
    ).rejects.toThrow(/al menos 10 caracteres/);
    await expect(
      setAdminPassword(appUrl, { usuario: users.normal!.usuario, contrasena: 'sinnumeroalguno' }),
    ).rejects.toThrow(/al menos un número/);
    expect((await rowOf(users.dba!.id)).contrasena_hash).toBe(before);
  });

  it('refuses a user that does not exist', async () => {
    await expect(
      setAdminPassword(appUrl, { usuario: 'nadie.asi', contrasena: RECOVERED }),
    ).rejects.toThrow(/no user named "nadie.asi"/);
  });

  it('refuses someone who is not an administrator, and changes nothing', async () => {
    for (const key of ['dba', 'programador'] as const) {
      const before = (await rowOf(users[key]!.id)).contrasena_hash;
      await expect(
        setAdminPassword(appUrl, { usuario: users[key]!.usuario, contrasena: RECOVERED }),
      ).rejects.toThrow(/is not an administrator/);
      expect((await rowOf(users[key]!.id)).contrasena_hash).toBe(before);
      expect((await login(users[key]!.usuario, TEST_PASSWORD)).status).toBe(200);
    }
  });
});

describe('the command line', () => {
  it('reads the arguments, and never a password', () => {
    expect(parseCliArgs([])).toEqual({ help: false });
    expect(parseCliArgs(['--usuario', 'maria'])).toEqual({ help: false, usuario: 'maria' });
    expect(parseCliArgs(['--usuario=maria'])).toEqual({ help: false, usuario: 'maria' });
    expect(parseCliArgs(['--help']).help).toBe(true);
    expect(() => parseCliArgs(['--usuario'])).toThrow(/needs a name/);
    expect(() => parseCliArgs(['--usuario='])).toThrow(/needs a name/);
    expect(() => parseCliArgs(['--password', 'x'])).toThrow(/never an argument/);
    expect(() => parseCliArgs(['--contrasena=x'])).toThrow(/never an argument/);
    expect(() => parseCliArgs(['--otra'])).toThrow(/Unknown argument/);
  });

  it('reads the first line of the standard input, without the line break', async () => {
    expect(await readFirstLine(Readable.from(['Clave-segura-123\nlo demás']))).toBe(
      'Clave-segura-123',
    );
    expect(await readFirstLine(Readable.from(['Clave-segura-123\r\n']))).toBe('Clave-segura-123');
    expect(await readFirstLine(Readable.from(['Clave-', 'segura-123\n']))).toBe('Clave-segura-123');
    expect(await readFirstLine(Readable.from(['sin salto']))).toBe('sin salto');
    expect(await readFirstLine(Readable.from([]))).toBe('');
  });
});

/** Superuser of the test database: only to read the history and to leave id 1 as it was. */
function pgAdmin(): pg.Client {
  return new pg.Client({ connectionString: databaseUrl(readConnection().adminUrl, TEST_DATABASE) });
}
