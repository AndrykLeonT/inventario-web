// POST /api/solicitudes (HU-21.1) from the outside: real HTTP requests, the real database and the real roles. This
// spec commits, so it removes what it created (committed.ts).
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SESSION_COOKIE } from '../src/auth/auth.constants.js';
import { makeUser, startApp, TEST_PASSWORD, type TestUser } from './utils/auth-app.ts';
import { beginCommitted, removeCommitted, trackCommitted } from './utils/committed.ts';
import { closeDatabase, database } from './utils/transaction.ts';

let app: INestApplication;
let base: string;
const users: Record<string, TestUser> = {};
const tokens: Record<string, string> = {};

beforeAll(async () => {
  await beginCommitted();
  for (const [key, rol] of [
    ['admin', 'administrador'],
    ['dba', 'trabajador'],
    ['programador', 'programador'],
  ] as const) {
    users[key] = await makeUser(`sn.${key}`, rol, { withPassword: true });
  }
  ({ app, base } = await startApp());
  for (const key of Object.keys(users)) tokens[key] = await openSession(users[key]!.usuario);
});

afterAll(async () => {
  await app?.close();
  await database.run({ rol: 'rol_login' }, (tx) =>
    tx.sesion.deleteMany({ where: { usuario_id: { in: Object.values(users).map((u) => u.id) } } }),
  );
  await removeCommitted();
  await closeDatabase();
});

async function openSession(usuario: string): Promise<string> {
  const response = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ usuario, contrasena: TEST_PASSWORD }),
  });
  expect(response.status).toBe(200);
  const cookie = response.headers.getSetCookie()[0] ?? '';
  return new RegExp(`^${SESSION_COOKIE}=([A-Za-z0-9_-]{43});`).exec(cookie)![1]!;
}

async function crear(token: string | undefined, body: unknown) {
  const response = await fetch(`${base}/api/solicitudes`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token && { cookie: `${SESSION_COOKIE}=${token}` }),
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, json: (await response.json()) as Record<string, unknown> };
}

const solicitud = {
  claveEnvio: randomUUID(),
  datosGenerales: {
    numOficio: 'OF-HTTP',
    dependencia: { texto: 'Dependencia HTTP HU-21' },
    responsable: 'Ana',
    proyecto: { texto: 'Proyecto HTTP HU-21' },
  },
  tarjetas: [{ tipo: 'base_datos', nombre: 'BD' }],
};

describe('POST /api/solicitudes', () => {
  it('asks for a session, and refuses the department', async () => {
    expect((await crear(undefined, solicitud)).status).toBe(401);
    expect((await crear(tokens['dba'], solicitud)).status).toBe(403);
    expect((await crear(tokens['admin'], solicitud)).status).toBe(403);
  });

  it('the programador creates it and gets the folio', async () => {
    const answer = await crear(tokens['programador'], solicitud);
    expect(answer.status).toBe(201);
    expect(answer.json['folio']).toMatch(/^SOL-\d{4}-\d+$/);
    const id = answer.json['id'] as number;
    const tarjetas = await database.run({ rol: 'rol_administrador', usuarioId: 1 }, (tx) =>
      tx.elemento_solicitado.findMany({ where: { solicitud_id: id }, select: { id: true } }),
    );
    trackCommitted({ solicitudIds: [id], tarjetaIds: tarjetas.map((t) => t.id) });
    expect(tarjetas).toHaveLength(1);
  });

  it('the same capture sent several times at once is saved once', async () => {
    const repetida = { ...solicitud, claveEnvio: randomUUID() };
    const answers = await Promise.all(
      Array.from({ length: 5 }, () => crear(tokens['programador'], repetida)),
    );
    expect(answers.map((a) => a.status)).toEqual([201, 201, 201, 201, 201]);
    expect(new Set(answers.map((a) => a.json['folio'])).size).toBe(1);
    expect(answers.filter((a) => a.json['yaExistia'] === false)).toHaveLength(1);
    const id = answers[0]!.json['id'] as number;
    const tarjetas = await database.run({ rol: 'rol_administrador', usuarioId: 1 }, (tx) =>
      tx.elemento_solicitado.findMany({ where: { solicitud_id: id }, select: { id: true } }),
    );
    trackCommitted({ solicitudIds: [id], tarjetaIds: tarjetas.map((t) => t.id) });
    expect(tarjetas).toHaveLength(1);
  });

  it('a wrong one is a 400 with the field and saves nothing', async () => {
    const contar = () =>
      database.run({ rol: 'rol_administrador', usuarioId: 1 }, (tx) => tx.solicitud.count());
    const antes = await contar();
    const answer = await crear(tokens['programador'], {
      ...solicitud,
      claveEnvio: randomUUID(),
      tarjetas: [{ tipo: 'aplicacion', nombre: 'x', criticidadId: 2_000_000_000 }],
    });
    expect(answer.status).toBe(400);
    expect(answer.json['fields']).toHaveProperty(['tarjetas.0.criticidadId']);
    expect(await contar()).toBe(antes);
  });
});

describe('GET /api/solicitudes/catalogos (HU-21.2)', () => {
  const pedir = (token: string | undefined) =>
    fetch(`${base}/api/solicitudes/catalogos`, {
      headers: token ? { cookie: `${SESSION_COOKIE}=${token}` } : {},
    });

  it('is only for the programador', async () => {
    expect((await pedir(undefined)).status).toBe(401);
    expect((await pedir(tokens['dba'])).status).toBe(403);
    expect((await pedir(tokens['admin'])).status).toBe(403);
  });

  it('gives the id and name of the active values, and nothing else', async () => {
    const admin = { rol: 'rol_administrador', usuarioId: 1 } as const;
    const apagado = await database.run(admin, (tx) =>
      tx.criticidad.create({ data: { nombre: 'Apagada HU-21.2', activo: false } }),
    );
    const response = await pedir(tokens['programador']);
    expect(response.status).toBe(200);
    const listas = (await response.json()) as Record<string, { id: number; nombre: string }[]>;
    expect(Object.keys(listas)).toEqual([
      'tipoComponente',
      'arquitectura',
      'despliegue',
      'criticidad',
      'estiloApi',
    ]);
    expect(listas['criticidad']!.map((v) => v.id)).not.toContain(apagado.id);
    for (const valor of Object.values(listas).flat()) {
      expect(Object.keys(valor)).toEqual(['id', 'nombre']);
    }
    // A catalog value nothing uses can be deleted for real (D-90)
    await database.run(admin, (tx) => tx.criticidad.delete({ where: { id: apagado.id } }));
  });
});
