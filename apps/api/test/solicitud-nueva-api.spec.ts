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

describe('GET /api/solicitudes (HU-22)', () => {
  const pedir = (token: string | undefined) =>
    fetch(`${base}/api/solicitudes`, {
      headers: token ? { cookie: `${SESSION_COOKIE}=${token}` } : {},
    });

  it('is only for the programador', async () => {
    expect((await pedir(undefined)).status).toBe(401);
    expect((await pedir(tokens['dba'])).status).toBe(403);
    expect((await pedir(tokens['admin'])).status).toBe(403);
    expect((await pedir(tokens['programador'])).status).toBe(200);
  });
});

describe('GET /api/solicitudes/:id (HU-23)', () => {
  const pedir = (token: string | undefined, id: string) =>
    fetch(`${base}/api/solicitudes/${id}`, {
      headers: token ? { cookie: `${SESSION_COOKIE}=${token}` } : {},
    });

  it('is only for the programador, and one that is not there is a 404', async () => {
    expect((await pedir(undefined, '1')).status).toBe(401);
    expect((await pedir(tokens['dba'], '1')).status).toBe(403);
    expect((await pedir(tokens['admin'], '1')).status).toBe(403);
    expect((await pedir(tokens['programador'], '2000000')).status).toBe(404);
    expect((await pedir(tokens['programador'], 'abc')).status).toBe(404);
    // `catalogos` is its own route and not an id
    expect((await pedir(tokens['programador'], 'catalogos')).status).toBe(200);
  });
});

describe('editing over HTTP (HU-24)', () => {
  const pedir = (token: string | undefined, path: string, body?: unknown) =>
    fetch(`${base}/api/solicitudes/${path}`, {
      method: body ? 'PUT' : 'GET',
      headers: {
        'content-type': 'application/json',
        ...(token && { cookie: `${SESSION_COOKIE}=${token}` }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });

  it('asks for a session, and one that is not there is a 404 for every role', async () => {
    const cambios = { ...solicitud, version: 1 };
    for (const [path, body] of [['2000000/edicion'], ['2000000', cambios]] as const) {
      expect((await pedir(undefined, path, body)).status).toBe(401);
      expect((await pedir(tokens['dba'], path, body)).status).toBe(404);
      expect((await pedir(tokens['admin'], path, body)).status).toBe(404);
      expect((await pedir(tokens['programador'], path, body)).status).toBe(404);
    }
  });
});

describe('cancelling over HTTP (HU-25)', () => {
  const cancelar = async (token: string | undefined, id: number | string) => {
    const response = await fetch(`${base}/api/solicitudes/${id}/cancelar`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token && { cookie: `${SESSION_COOKIE}=${token}` }),
      },
      body: JSON.stringify({ version: 1 }),
    });
    return response.status;
  };

  it('is for its programador, once; the department needs a reason and the DBA to attend it', async () => {
    expect(await cancelar(undefined, 1)).toBe(401);
    expect(await cancelar(tokens['admin'], 2_000_000)).toBe(404);
    expect(await cancelar(tokens['programador'], 2_000_000)).toBe(404);

    const creada = await crear(tokens['programador'], {
      ...solicitud,
      claveEnvio: randomUUID(),
    });
    const id = creada.json['id'] as number;
    const tarjetas = await database.run({ rol: 'rol_administrador', usuarioId: 1 }, (tx) =>
      tx.elemento_solicitado.findMany({ where: { solicitud_id: id }, select: { id: true } }),
    );
    trackCommitted({ solicitudIds: [id], tarjetaIds: tarjetas.map((t) => t.id) });
    expect(await cancelar(tokens['dba'], id)).toBe(403);
    expect(await cancelar(tokens['admin'], id)).toBe(400);
    expect(await cancelar(tokens['programador'], id)).toBe(200);
    // Already cancelled: the policy does not let it be cancelled again
    expect(await cancelar(tokens['programador'], id)).toBe(403);
  });
});

describe('the tray over HTTP (HU-26)', () => {
  const pedir = async (token: string | undefined, path: string) => {
    const response = await fetch(`${base}/api/solicitudes/${path}`, {
      headers: token ? { cookie: `${SESSION_COOKIE}=${token}` } : {},
    });
    return response.status;
  };

  it('is only for the administrador, and `bandeja` is not read as a number', async () => {
    for (const path of ['bandeja', 'bandeja/opciones']) {
      expect(await pedir(undefined, path)).toBe(401);
      expect(await pedir(tokens['dba'], path)).toBe(403);
      expect(await pedir(tokens['programador'], path)).toBe(403);
      expect(await pedir(tokens['admin'], path)).toBe(200);
    }
    expect(await pedir(tokens['admin'], 'bandeja?estado=otro')).toBe(400);
    for (const path of ['archivo', 'archivo/opciones']) {
      expect(await pedir(undefined, path)).toBe(401);
      expect(await pedir(tokens['programador'], path)).toBe(403);
      expect(await pedir(tokens['dba'], path)).toBe(200);
      expect(await pedir(tokens['admin'], path)).toBe(200);
    }
  });
});

describe('assigning over HTTP (HU-27)', () => {
  const pedir = async (token: string | undefined, path: string, body?: unknown) => {
    const response = await fetch(`${base}/api/solicitudes/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        ...(token && { cookie: `${SESSION_COOKIE}=${token}` }),
        ...(body !== undefined && { 'content-type': 'application/json' }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    return response.status;
  };

  it('is only for the administrador', async () => {
    const body = { version: 1, encargadoId: 1 };
    for (const [path, envio] of [
      ['encargados', undefined],
      ['999999999/asignar', body],
    ] as const) {
      expect(await pedir(tokens['dba'], path, envio)).toBe(403);
      expect(await pedir(tokens['programador'], path, envio)).toBe(403);
    }
    expect(await pedir(tokens['admin'], 'encargados')).toBe(200);
    expect(await pedir(tokens['admin'], '999999999/asignar', body)).toBe(404);
  });
});

describe('who attends over HTTP (HU-28, HU-54)', () => {
  const pedir = async (token: string | undefined, path: string) => {
    const response = await fetch(`${base}/api/solicitudes/${path}`, {
      headers: token ? { cookie: `${SESSION_COOKIE}=${token}` } : {},
    });
    return response.status;
  };

  it('is for the department, and `asignadas` is not read as a number', async () => {
    for (const path of ['asignadas', '999999999/atencion']) {
      expect(await pedir(undefined, path)).toBe(401);
      expect(await pedir(tokens['programador'], path)).toBe(403);
    }
    expect(await pedir(tokens['dba'], 'asignadas')).toBe(200);
    expect(await pedir(tokens['admin'], 'asignadas')).toBe(200);
    expect(await pedir(tokens['dba'], '999999999/atencion')).toBe(404);
    expect(await pedir(tokens['programador'], 'para-crear?entidad=api')).toBe(403);
    expect(await pedir(tokens['dba'], 'para-crear?entidad=api')).toBe(200);
    expect(await pedir(tokens['dba'], 'para-crear?entidad=red')).toBe(400);
  });

  it('refuses the DBA a solicitud that is not assigned to them', async () => {
    const answer = await crear(tokens['programador'], { ...solicitud, claveEnvio: randomUUID() });
    const id = answer.json['id'] as number;
    const tarjetas = await database.run({ rol: 'rol_administrador', usuarioId: 1 }, (tx) =>
      tx.elemento_solicitado.findMany({ where: { solicitud_id: id }, select: { id: true } }),
    );
    trackCommitted({ solicitudIds: [id], tarjetaIds: tarjetas.map((t) => t.id) });
    expect(await pedir(tokens['dba'], `${id}/atencion`)).toBe(403);
    expect(await pedir(tokens['admin'], `${id}/atencion`)).toBe(200);
    expect(await pedir(tokens['dba'], `${id}/edicion`)).toBe(403);
    expect(await pedir(tokens['admin'], `${id}/edicion`)).toBe(200);

    const enviar = async (
      token: string | undefined,
      path: string,
      method: string,
      body: unknown,
    ) => {
      const response = await fetch(`${base}/api/solicitudes/${id}/${path}`, {
        method,
        headers: { 'content-type': 'application/json', cookie: `${SESSION_COOKIE}=${token}` },
        body: JSON.stringify(body),
      });
      return response.status;
    };
    for (const token of [tokens['programador'], tokens['dba']]) {
      expect(await enviar(token, 'estado', 'POST', { version: 1, accion: 'iniciar' })).toBe(403);
      expect(await enviar(token, 'notas', 'PUT', { version: 1, notas: 'x' })).toBe(403);
    }
  });
});
