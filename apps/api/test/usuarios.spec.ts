// Gestionar usuarios (HU-03, D-72, D-106) from the outside: real HTTP requests, the real database and the real roles
// of PostgreSQL. The users are committed (utils/committed.ts) because each request uses its own connection.
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOGIN_MAX_ATTEMPTS, SESSION_COOKIE } from '../src/auth/auth.constants.js';
import { makeUser, startApp, TEST_PASSWORD, type TestUser } from './utils/auth-app.ts';
import { createCommittedFixture, removeCommitted, trackCommitted } from './utils/committed.ts';
import { closeDatabase, database } from './utils/transaction.ts';
import type { SolicitudFixture } from './utils/solicitud-fixture.ts';

let app: INestApplication;
let base: string;
let fixture: SolicitudFixture;
const users: Record<string, TestUser> = {};
const tokens: Record<string, string> = {};
const createdIds: number[] = [];
const INITIAL = 'Inicial-clave-123';
const TEMPORARY = 'Temporal-clave-456';

beforeAll(async () => {
  const withPassword = { withPassword: true };
  for (const key of ['boss', 'bossLock', 'adminOff', 'adminDemote', 'adminLock', 'adminDemote2']) {
    users[key] = await makeUser(`g.${key}`, 'administrador', withPassword);
  }
  for (const key of [
    'dba',
    'dbaReset',
    'dbaOff',
    'dbaToProg',
    'dbaPromote',
    'dbaName',
    'dbaLocked',
  ]) {
    users[key] = await makeUser(`g.${key}`, 'trabajador', withPassword);
  }
  users.programador = await makeUser('g.programador', 'programador', withPassword);
  users.progToDba = await makeUser('g.progToDba', 'programador', withPassword);
  users.dbaSearch = await makeUser('g.dbaSearch', 'trabajador', withPassword);
  fixture = await createCommittedFixture();
  ({ app, base } = await startApp());
  for (const key of ['boss', 'bossLock', 'dba', 'programador']) {
    tokens[key] = await openSession(users[key]!.usuario);
  }
});

afterAll(async () => {
  await app?.close();
  const ids = [...Object.values(users).map((u) => u.id), ...fixture.usuarioIds, ...createdIds];
  await database.run({ rol: 'rol_login' }, (tx) =>
    tx.sesion.deleteMany({ where: { usuario_id: { in: ids } } }),
  );
  await removeCommitted().finally(closeDatabase);
});

interface Answer {
  status: number;
  json: Record<string, unknown> | Record<string, unknown>[] | undefined;
  setCookie: string[];
}
const body = (answer: Answer) => answer.json as Record<string, unknown>;
const rows = (answer: Answer) => answer.json as Record<string, unknown>[];

async function send(path: string, init: RequestInit = {}): Promise<Answer> {
  const response = await fetch(`${base}/api/${path}`, init);
  const text = await response.text();
  return {
    status: response.status,
    json: text ? JSON.parse(text) : undefined,
    setCookie: response.headers.getSetCookie(),
  };
}

const JSON_HEADERS = { 'content-type': 'application/json' };
const login = (usuario: string, contrasena: string) =>
  send('auth/login', {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ usuario, contrasena }),
  });

async function openSession(usuario: string, contrasena = TEST_PASSWORD): Promise<string> {
  const answer = await login(usuario, contrasena);
  expect(answer.status).toBe(200);
  return new RegExp(`^${SESSION_COOKIE}=([A-Za-z0-9_-]{43});`).exec(answer.setCookie[0] ?? '')![1]!;
}

const call = (token: string | undefined, method: string, path: string, payload?: unknown) =>
  send(path, {
    method,
    headers: { ...JSON_HEADERS, ...(token ? { cookie: `${SESSION_COOKIE}=${token}` } : {}) },
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
  });
const boss = (method: string, path: string, payload?: unknown) =>
  call(tokens.boss, method, path, payload);
const meStatus = async (token: string) => (await call(token, 'GET', 'auth/me')).status;

/** Assigns a request of the fixture to a user, committed (the assignment is its own task: here it is done directly). */
async function assign(solicitudId: number, usuarioId: number | null, estado = 'asignado') {
  await database.run({ rol: 'rol_administrador', usuarioId: 1 }, (tx) =>
    tx.solicitud.update({
      where: { id: solicitudId },
      data: { asignado_a_id: usuarioId, estado: estado as 'asignado' },
      select: { id: true },
    }),
  );
}

describe('who can enter', () => {
  const routes: [string, string, unknown?][] = [
    ['GET', 'usuarios'],
    ['GET', 'usuarios/1'],
    ['POST', 'usuarios', {}],
    ['PATCH', 'usuarios/1', {}],
    ['PUT', 'usuarios/1/contrasena', {}],
    ['PUT', 'usuarios/1/estado', {}],
  ];

  it.each(['programador', 'dba'])('answers 403 to the %s on every route', async (key) => {
    for (const [method, path, payload] of routes) {
      const answer = await call(tokens[key], method, path, payload);
      expect(answer.status, `${method} ${path}`).toBe(403);
      expect(body(answer).code).toBe('forbidden');
    }
  });

  it('answers 401 without a session', async () => {
    for (const [method, path, payload] of routes) {
      expect((await call(undefined, method, path, payload)).status, `${method} ${path}`).toBe(401);
    }
  });
});

describe('GET /api/usuarios', () => {
  it('lists the users without anything secret', async () => {
    const answer = await boss('GET', 'usuarios');
    expect(answer.status).toBe(200);
    const list = rows(answer);
    expect(list.length).toBeGreaterThanOrEqual(Object.keys(users).length);
    for (const row of list) {
      expect(Object.keys(row).sort()).toEqual(['activo', 'id', 'nombreCompleto', 'rol', 'usuario']);
    }
    expect(JSON.stringify(list)).not.toMatch(/argon2|hash|intentos|bloqueado/i);
    expect(list.find((r) => r.id === users.dba!.id)).toMatchObject({
      usuario: users.dba!.usuario,
      rol: 'trabajador',
      activo: true,
    });
  });

  it('searches by name or user, without regard to case, spaces or accents', async () => {
    await call(tokens.boss, 'PATCH', `usuarios/${users.dbaSearch!.id}`, {
      nombreCompleto: 'José Ángel Núñez Peña',
    });
    for (const text of ['jose angel', 'NUÑEZ', 'josé  ángel núñez', 'g.dbaSearch'.toUpperCase()]) {
      const found = rows(await boss('GET', `usuarios?buscar=${encodeURIComponent(text)}`));
      expect(
        found.some((r) => r.id === users.dbaSearch!.id),
        text,
      ).toBe(true);
    }
    const none = rows(await boss('GET', 'usuarios?buscar=zzzz-no-existe-zzzz'));
    expect(none).toEqual([]);
  });

  it('does not take % or _ as wildcards', async () => {
    expect(rows(await boss('GET', `usuarios?buscar=${encodeURIComponent('%')}`))).toEqual([]);
  });

  it('filters by role and by state', async () => {
    const admins = rows(await boss('GET', 'usuarios?rol=administrador'));
    expect(admins.length).toBeGreaterThan(0);
    expect(admins.every((r) => r.rol === 'administrador')).toBe(true);
    const inactive = rows(await boss('GET', 'usuarios?estado=inactivo'));
    expect(inactive.every((r) => r.activo === false)).toBe(true);
    const active = rows(await boss('GET', 'usuarios?estado=activo&rol=programador'));
    expect(active.every((r) => r.activo === true && r.rol === 'programador')).toBe(true);
  });

  it('answers 400 to a filter that is not valid', async () => {
    for (const query of ['rol=root', 'estado=quizas', `buscar=${'x'.repeat(300)}`]) {
      const answer = await boss('GET', `usuarios?${query}`);
      expect(answer.status, query).toBe(400);
      expect(body(answer).fields).toBeTruthy();
    }
  });
});

describe('GET /api/usuarios/:id', () => {
  it('returns one user, and 404 for one that does not exist or an id that is not valid', async () => {
    expect(body(await boss('GET', `usuarios/${users.dba!.id}`))).toMatchObject({
      id: users.dba!.id,
      rol: 'trabajador',
    });
    for (const id of ['999999999', '0', '-1', 'abc', '1.5', '99999999999']) {
      const answer = await boss('GET', `usuarios/${id}`);
      expect(answer.status, id).toBe(404);
      expect(body(answer).message).toBe('No se encontró ese usuario.');
    }
  });
});

describe('POST /api/usuarios', () => {
  const valid = {
    nombreCompleto: 'Persona Nueva',
    usuario: 'g.nueva',
    rol: 'trabajador',
    contrasena: INITIAL,
  };

  it('creates the user: it signs in with the initial password and has to change it', async () => {
    const answer = await boss('POST', 'usuarios', {
      ...valid,
      nombreCompleto: '  Persona Nueva  ',
    });
    expect(answer.status).toBe(201);
    const created = body(answer);
    createdIds.push(created.id as number);
    trackCommitted({ usuarioIds: [created.id as number] });
    expect(created).toEqual({
      id: created.id,
      nombreCompleto: 'Persona Nueva',
      usuario: 'g.nueva',
      rol: 'trabajador',
      activo: true,
    });
    const session = await login('g.nueva', INITIAL);
    expect(session.status).toBe(200);
    expect(body(session)).toMatchObject({ rol: 'trabajador', debeCambiarContrasena: true });
  });

  it('refuses a name of user that exists, whatever its case', async () => {
    for (const usuario of ['g.nueva', 'G.NUEVA']) {
      const answer = await boss('POST', 'usuarios', { ...valid, usuario });
      expect(answer.status, usuario).toBe(409);
      expect(body(answer).fields).toEqual({ usuario: 'Ese nombre de usuario ya está en uso.' });
    }
  });

  it('answers with the message of each field that is wrong', async () => {
    const answer = await boss('POST', 'usuarios', {
      nombreCompleto: '   ',
      usuario: 'a b',
      rol: 'root',
      contrasena: 'corta',
    });
    expect(answer.status).toBe(400);
    const fields = body(answer).fields as Record<string, string>;
    expect(Object.keys(fields).sort()).toEqual(['contrasena', 'nombreCompleto', 'rol', 'usuario']);
    expect(fields.contrasena).toMatch(/al menos 10 caracteres/);
    const empty = await boss('POST', 'usuarios', {});
    expect(empty.status).toBe(400);
    expect(Object.keys(body(empty).fields as object).sort()).toEqual([
      'contrasena',
      'nombreCompleto',
      'rol',
      'usuario',
    ]);
  });

  it('ignores what the form does not offer (the id, the state, the temporary mark)', async () => {
    const answer = await boss('POST', 'usuarios', {
      ...valid,
      usuario: 'g.nueva2',
      id: 1,
      activo: false,
      debe_cambiar_contrasena: false,
      contrasena_hash: 'x',
    });
    expect(answer.status).toBe(201);
    createdIds.push(body(answer).id as number);
    trackCommitted({ usuarioIds: [body(answer).id as number] });
    expect(body(answer)).toMatchObject({ activo: true });
    expect(body(answer).id).not.toBe(1);
    expect(body(await login('g.nueva2', INITIAL))).toMatchObject({ debeCambiarContrasena: true });
  });
});

describe('PATCH /api/usuarios/:id', () => {
  it('changes the name and nothing else, and never the name of user (D-82)', async () => {
    const answer = await boss('PATCH', `usuarios/${users.dbaName!.id}`, {
      nombreCompleto: 'Nombre Cambiado',
      usuario: 'otro.usuario',
    });
    expect(answer.status).toBe(200);
    expect(body(answer)).toMatchObject({
      nombreCompleto: 'Nombre Cambiado',
      usuario: users.dbaName!.usuario,
      rol: 'trabajador',
    });
  });

  it('answers 400 when there is nothing to change or the data is not valid', async () => {
    const id = users.dbaName!.id;
    expect((await boss('PATCH', `usuarios/${id}`, {})).status).toBe(400);
    expect((await boss('PATCH', `usuarios/${id}`, { nombreCompleto: ' ' })).status).toBe(400);
    expect((await boss('PATCH', `usuarios/${id}`, { rol: 'root' })).status).toBe(400);
    expect((await boss('PATCH', '/usuarios/999999999', { nombreCompleto: 'X' })).status).toBe(404);
  });

  it('changes a role up or down when nothing stands in the way', async () => {
    const up = await boss('PATCH', `usuarios/${users.dbaPromote!.id}`, { rol: 'administrador' });
    expect(up.status).toBe(200);
    expect(body(up).rol).toBe('administrador');
    const down = await boss('PATCH', `usuarios/${users.dbaToProg!.id}`, { rol: 'programador' });
    expect(down.status).toBe(200);
    expect(body(down).rol).toBe('programador');
    const toDba = await boss('PATCH', `usuarios/${users.progToDba!.id}`, { rol: 'trabajador' });
    expect(body(toDba).rol).toBe('trabajador');
  });

  it('the new role is the one the person has in their next request', async () => {
    const token = await openSession(users.progToDba!.usuario);
    expect((await call(token, 'GET', 'usuarios')).status).toBe(403);
    await boss('PATCH', `usuarios/${users.progToDba!.id}`, { rol: 'administrador' });
    expect((await call(token, 'GET', 'usuarios')).status).toBe(200);
  });

  it('nobody changes their own role, but anybody changes their own name', async () => {
    const own = await boss('PATCH', `usuarios/${users.boss!.id}`, { rol: 'trabajador' });
    expect(own.status).toBe(403);
    expect(body(own).message).toBe('No puedes cambiar tu propio rol.');
    expect(
      (await boss('PATCH', `usuarios/${users.boss!.id}`, { rol: 'administrador' })).status,
    ).toBe(200); // the same role is not a change
    expect(
      (await boss('PATCH', `usuarios/${users.boss!.id}`, { nombreCompleto: 'Jefe Cambiado' }))
        .status,
    ).toBe(200);
  });

  it('does not make a programador of someone with open requests, and lists them', async () => {
    await assign(fixture.s1.id, fixture.d1);
    const answer = await boss('PATCH', `usuarios/${fixture.d1}`, { rol: 'programador' });
    expect(answer.status).toBe(409);
    expect(body(answer).code).toBe('dependientes_vigentes');
    expect(body(answer).message).toBe(
      'Tiene 1 solicitud vigente asignada. Reasígnala antes de cambiarle el rol a Programador.',
    );
    expect(body(answer).items).toEqual([
      { label: expect.stringContaining(fixture.s1.folio), detail: 'Asignado' },
    ]);
    // a name change is not blocked by it
    expect(
      (await boss('PATCH', `usuarios/${fixture.d1}`, { nombreCompleto: 'Con solicitud' })).status,
    ).toBe(200);
    await assign(fixture.s1.id, users.dba!.id); // reassigned: the request is no longer d1's
    expect((await boss('PATCH', `usuarios/${fixture.d1}`, { rol: 'programador' })).status).toBe(
      200,
    );
  });

  describe('the role of another administrator', () => {
    it('needs the password of that administrator', async () => {
      const id = users.adminDemote!.id;
      const missing = await boss('PATCH', `usuarios/${id}`, { rol: 'trabajador' });
      expect(missing.status).toBe(400);
      expect(body(missing).fields).toEqual({
        contrasenaAdministrador: 'Escribe la contraseña de ese administrador.',
      });
      const wrong = await boss('PATCH', `usuarios/${id}`, {
        rol: 'trabajador',
        contrasenaAdministrador: 'Equivocada-123',
      });
      expect(wrong.status).toBe(400);
      expect(body(wrong).fields).toEqual({
        contrasenaAdministrador: 'La contraseña de ese administrador no es correcta.',
      });
      expect(body(await boss('GET', `usuarios/${id}`)).rol).toBe('administrador');

      const right = await boss('PATCH', `usuarios/${id}`, {
        rol: 'trabajador',
        contrasenaAdministrador: TEST_PASSWORD,
      });
      expect(right.status).toBe(200);
      expect(body(right).rol).toBe('trabajador');
    });

    it('is not asked for when the name changes or when the role is the same', async () => {
      const id = users.adminDemote2!.id;
      expect(
        (await boss('PATCH', `usuarios/${id}`, { nombreCompleto: 'Solo nombre' })).status,
      ).toBe(200);
      expect((await boss('PATCH', `usuarios/${id}`, { rol: 'administrador' })).status).toBe(200);
    });

    it('is not asked for when someone is promoted to administrator', async () => {
      const answer = await boss('PATCH', `usuarios/${users.dbaLocked!.id}`, {
        rol: 'administrador',
      });
      expect(answer.status).toBe(200);
    });
  });
});

describe('PUT /api/usuarios/:id/contrasena', () => {
  it('defines a temporary password: it is the only one that works, and it has to be changed', async () => {
    const id = users.dbaReset!.id;
    const old = await openSession(users.dbaReset!.usuario);
    expect(await meStatus(old)).toBe(200);

    const answer = await boss('PUT', `usuarios/${id}/contrasena`, { contrasena: TEMPORARY });
    expect(answer.status).toBe(204);

    expect(await meStatus(old)).toBe(401); // its sessions are closed
    expect((await login(users.dbaReset!.usuario, TEST_PASSWORD)).status).toBe(401);
    const session = await login(users.dbaReset!.usuario, TEMPORARY);
    expect(session.status).toBe(200);
    expect(body(session)).toMatchObject({ debeCambiarContrasena: true });
  });

  it('lifts the lock of the account', async () => {
    const id = users.dbaLocked!.id; // an administrator now: it was promoted above, so it is the one to lock
    for (let i = 0; i < LOGIN_MAX_ATTEMPTS; i += 1)
      await login(users.dbaLocked!.usuario, 'Mala-clave-123');
    expect((await login(users.dbaLocked!.usuario, TEST_PASSWORD)).status).toBe(401);
    expect((await boss('PUT', `usuarios/${id}/contrasena`, { contrasena: TEMPORARY })).status).toBe(
      204,
    );
    expect((await login(users.dbaLocked!.usuario, TEMPORARY)).status).toBe(200);
  });

  it('nobody resets their own: that is Mi cuenta, which asks for the current password', async () => {
    const answer = await boss('PUT', `usuarios/${users.boss!.id}/contrasena`, {
      contrasena: TEMPORARY,
    });
    expect(answer.status).toBe(403);
    expect(body(answer).message).toBe('Para cambiar tu propia contraseña usa Mi cuenta.');
    expect((await login(users.boss!.usuario, TEST_PASSWORD)).status).toBe(200);
  });

  it('applies the rules of the password, and answers 404 for a user that does not exist', async () => {
    const id = users.dbaReset!.id;
    for (const contrasena of [
      'corta1',
      'sinnumeroalguno',
      '1234567890123',
      'x'.repeat(201),
      '',
      5,
      undefined,
    ]) {
      const answer = await boss('PUT', `usuarios/${id}/contrasena`, { contrasena });
      expect(answer.status, String(contrasena)).toBe(400);
      expect(Object.keys(body(answer).fields as object)).toEqual(['contrasena']);
    }
    expect(
      (await boss('PUT', 'usuarios/999999999/contrasena', { contrasena: TEMPORARY })).status,
    ).toBe(404);
  });

  it('the password never reaches the history of changes, which is signed by the administrator', async () => {
    const id = users.dbaReset!.id;
    await boss('PUT', `usuarios/${id}/contrasena`, { contrasena: 'Otra-temporal-789' });
    const history = await database.run(
      { rol: 'rol_administrador', usuarioId: 1 },
      (tx) =>
        tx.$queryRaw<{ campo: string; usuario_id: number }[]>`
          SELECT campo, usuario_id FROM historial_cambios
           WHERE tabla = 'usuario' AND registro_id = ${id}
             AND campo NOT IN ('creado_en', 'creado_por_id')`,
    );
    expect(JSON.stringify(history)).not.toContain('Otra-temporal-789');
    expect(JSON.stringify(history)).not.toMatch(/argon2/);
    expect(history.some((h) => h.usuario_id === users.boss!.id)).toBe(true);
  });
});

describe('PUT /api/usuarios/:id/estado', () => {
  it('deactivates: the person cannot sign in and the open session is closed; it activates again', async () => {
    const id = users.dbaOff!.id;
    const open = await openSession(users.dbaOff!.usuario);

    const off = await boss('PUT', `usuarios/${id}/estado`, { activo: false });
    expect(off.status).toBe(200);
    expect(body(off)).toMatchObject({ id, activo: false });
    expect(await meStatus(open)).toBe(401);
    expect((await login(users.dbaOff!.usuario, TEST_PASSWORD)).status).toBe(401);
    expect(body(await boss('GET', `usuarios/${id}`)).activo).toBe(false);

    const on = await boss('PUT', `usuarios/${id}/estado`, { activo: true });
    expect(body(on).activo).toBe(true);
    expect((await login(users.dbaOff!.usuario, TEST_PASSWORD)).status).toBe(200);
  });

  it('is the same to ask for the state it already has', async () => {
    const id = users.dba!.id;
    expect(body(await boss('PUT', `usuarios/${id}/estado`, { activo: true })).activo).toBe(true);
  });

  it('does not deactivate someone with open requests: it lists them, and works after reassigning', async () => {
    // The states follow the flow of a request: asignado, en curso, pendiente.
    for (const estado of ['asignado', 'en_curso', 'pendiente']) {
      await assign(fixture.s2.id, fixture.d2, estado);
      const answer = await boss('PUT', `usuarios/${fixture.d2}/estado`, { activo: false });
      expect(answer.status, estado).toBe(409);
      expect(body(answer).code).toBe('dependientes_vigentes');
      expect(body(answer).message).toBe('Tiene 1 solicitud vigente asignada. Reasígnala primero.');
      expect(body(answer).items).toEqual([
        {
          label: expect.stringContaining(fixture.s2.folio),
          detail: { asignado: 'Asignado', en_curso: 'En curso', pendiente: 'Pendiente' }[estado],
        },
      ]);
      expect(body(await boss('GET', `usuarios/${fixture.d2}`)).activo).toBe(true);
    }
    await assign(fixture.s2.id, users.dbaSearch!.id, 'pendiente');
    expect((await boss('PUT', `usuarios/${fixture.d2}/estado`, { activo: false })).status).toBe(
      200,
    );
  });

  it('lists several requests and counts them', async () => {
    const id = users.dbaName!.id;
    await assign(fixture.s1.id, id, 'asignado');
    await assign(fixture.s2.id, id, 'pendiente');
    const answer = await boss('PUT', `usuarios/${id}/estado`, { activo: false });
    expect(answer.status).toBe(409);
    expect(body(answer).message).toBe(
      'Tiene 2 solicitudes vigentes asignadas. Reasígnalas primero.',
    );
    expect(body(answer).items as unknown[]).toHaveLength(2);
  });

  it('nobody deactivates their own account', async () => {
    const answer = await boss('PUT', `usuarios/${users.boss!.id}/estado`, { activo: false });
    expect(answer.status).toBe(403);
    expect(body(answer).message).toBe('No puedes desactivar tu propia cuenta.');
    expect((await login(users.boss!.usuario, TEST_PASSWORD)).status).toBe(200);
  });

  it('needs the password of another administrator to deactivate it, and not to activate it', async () => {
    const id = users.adminOff!.id;
    const missing = await boss('PUT', `usuarios/${id}/estado`, { activo: false });
    expect(missing.status).toBe(400);
    expect(body(missing).fields).toEqual({
      contrasenaAdministrador: 'Escribe la contraseña de ese administrador.',
    });
    const wrong = await boss('PUT', `usuarios/${id}/estado`, {
      activo: false,
      contrasenaAdministrador: 'Equivocada-123',
    });
    expect(wrong.status).toBe(400);
    expect(body(wrong).fields).toEqual({
      contrasenaAdministrador: 'La contraseña de ese administrador no es correcta.',
    });
    expect(body(await boss('GET', `usuarios/${id}`)).activo).toBe(true);

    const right = await boss('PUT', `usuarios/${id}/estado`, {
      activo: false,
      contrasenaAdministrador: TEST_PASSWORD,
    });
    expect(right.status).toBe(200);
    expect(body(right).activo).toBe(false);
    expect((await login(users.adminOff!.usuario, TEST_PASSWORD)).status).toBe(401);
    // activating it again asks for nothing
    expect((await boss('PUT', `usuarios/${id}/estado`, { activo: true })).status).toBe(200);
  });

  it('the password of the administrator is not asked for to deactivate someone who is not one', async () => {
    const answer = await boss('PUT', `usuarios/${users.dbaToProg!.id}/estado`, { activo: false });
    expect(answer.status).toBe(200);
  });

  it('answers 400 when the state is not a boolean, and 404 for a user that does not exist', async () => {
    const id = users.dba!.id;
    for (const activo of ['false', 0, null, undefined]) {
      expect((await boss('PUT', `usuarios/${id}/estado`, { activo })).status, String(activo)).toBe(
        400,
      );
    }
    expect((await boss('PUT', 'usuarios/999999999/estado', { activo: false })).status).toBe(404);
  });
});

describe('guessing the password of an administrator', () => {
  it('locks the one who guesses, not the account that is guessed at', async () => {
    const id = users.adminLock!.id;
    for (let i = 0; i < LOGIN_MAX_ATTEMPTS; i += 1) {
      const answer = await call(tokens.bossLock, 'PUT', `usuarios/${id}/estado`, {
        activo: false,
        contrasenaAdministrador: `Equivocada-${i}-abc`,
      });
      expect(answer.status).toBe(400);
    }
    // Locked: even the right password is refused now…
    const locked = await call(tokens.bossLock, 'PUT', `usuarios/${id}/estado`, {
      activo: false,
      contrasenaAdministrador: TEST_PASSWORD,
    });
    expect(locked.status).toBe(403);
    expect(body(locked).message).toMatch(/bloqueada temporalmente/);
    expect(body(await boss('GET', `usuarios/${id}`)).activo).toBe(true);
    // …and the administrator that was guessed at is not locked
    expect((await login(users.adminLock!.usuario, TEST_PASSWORD)).status).toBe(200);
    // while the one who guessed cannot sign in
    expect((await login(users.bossLock!.usuario, TEST_PASSWORD)).status).toBe(401);
  });
});
