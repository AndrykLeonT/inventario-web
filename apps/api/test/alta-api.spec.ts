// The alta of a red and a VLAN (HU-07) from the outside: real HTTP requests, the real database and the real roles of
// PostgreSQL. What depends on the data is in alta.spec.ts; here the route: who may call it, what is a 404 and a 400, and
// that an alta is one transaction (a failure leaves nothing behind). This is the one spec of the alta that commits, so
// it removes what it created at the end, with the superuser (nothing is ever deleted by the application).
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SESSION_COOKIE } from '../src/auth/auth.constants.js';
import { makeUser, startApp, TEST_PASSWORD, type TestUser } from './utils/auth-app.ts';
import pg from 'pg';
import { TEST_DATABASE, databaseUrl, readConnection } from '../scripts/lib/create-database.ts';
import { closeDatabase, database } from './utils/transaction.ts';

let app: INestApplication;
let base: string;
const users: Record<string, TestUser> = {};
const tokens: Record<string, string> = {};

beforeAll(async () => {
  for (const [key, rol] of [
    ['admin', 'administrador'],
    ['dba', 'trabajador'],
    ['programador', 'programador'],
  ] as const) {
    users[key] = await makeUser(`al.${key}`, rol, { withPassword: true });
  }
  ({ app, base } = await startApp());
  for (const key of Object.keys(users)) tokens[key] = await openSession(users[key]!.usuario);
});

afterAll(async () => {
  await app?.close();
  await eliminarCreados();
  await database.run({ rol: 'rol_login' }, (tx) =>
    tx.sesion.deleteMany({ where: { usuario_id: { in: Object.values(users).map((u) => u.id) } } }),
  );
  await closeDatabase();
});

interface Answer {
  status: number;
  json: unknown;
  setCookie: string[];
}

async function send(path: string, init: RequestInit = {}): Promise<Answer> {
  const response = await fetch(`${base}/api/${path}`, init);
  const text = await response.text();
  return {
    status: response.status,
    json: text ? JSON.parse(text) : undefined,
    setCookie: response.headers.getSetCookie(),
  };
}

async function openSession(usuario: string): Promise<string> {
  const answer = await send('auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ usuario, contrasena: TEST_PASSWORD }),
  });
  expect(answer.status).toBe(200);
  return new RegExp(`^${SESSION_COOKIE}=([A-Za-z0-9_-]{43});`).exec(answer.setCookie[0] ?? '')![1]!;
}

const get = (token: string | undefined, path: string) =>
  send(path, { headers: token ? { cookie: `${SESSION_COOKIE}=${token}` } : {} });
const code = (answer: Answer) => (answer.json as { code: string }).code;

/** The ids of what the spec committed, to remove it. */
const creados = {
  redes: [] as number[],
  vlans: [] as number[],
  fortis: [] as number[],
  ips: [] as number[],
  tipos: [] as number[],
  hosts: [] as number[],
  servidores: [] as number[],
  sistemas: [] as number[],
};

const adminClient = () =>
  new pg.Client({ connectionString: databaseUrl(readConnection().adminUrl, TEST_DATABASE) });

async function eliminarCreados(): Promise<void> {
  const client = adminClient();
  await client.connect();
  try {
    await client.query('BEGIN');
    // replica: the triggers that forbid DELETE (and the history that is append-only) do not fire
    await client.query('SET LOCAL session_replication_role = replica');
    await client.query(
      `DELETE FROM historial_cambios
        WHERE (tabla = 'vlan' AND registro_id = ANY($1)) OR (tabla = 'red' AND registro_id = ANY($2))
           OR (tabla = 'forti' AND registro_id = ANY($3)) OR (tabla = 'ip' AND registro_id = ANY($4))
           OR (tabla = 'tipo_asignacion_ip' AND registro_id = ANY($5))
           OR (tabla = 'host_fisico' AND registro_id = ANY($6))
           OR (tabla = 'servidor_virtual' AND registro_id = ANY($7))
           OR (tabla = 'sistema_operativo' AND registro_id = ANY($8))`,
      [
        creados.vlans,
        creados.redes,
        creados.fortis,
        creados.ips,
        creados.tipos,
        creados.hosts,
        creados.servidores,
        creados.sistemas,
      ],
    );
    await client.query('DELETE FROM servidor_virtual WHERE id = ANY($1)', [creados.servidores]);
    await client.query('DELETE FROM sistema_operativo WHERE id = ANY($1)', [creados.sistemas]);
    await client.query('DELETE FROM host_fisico WHERE id = ANY($1)', [creados.hosts]);
    await client.query('DELETE FROM ip WHERE id = ANY($1)', [creados.ips]);
    await client.query('DELETE FROM tipo_asignacion_ip WHERE id = ANY($1)', [creados.tipos]);
    await client.query('DELETE FROM vlan WHERE id = ANY($1)', [creados.vlans]);
    await client.query('DELETE FROM red WHERE id = ANY($1)', [creados.redes]);
    await client.query('DELETE FROM forti WHERE id = ANY($1)', [creados.fortis]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

async function tiposConNombre(nombre: string): Promise<number[]> {
  const client = adminClient();
  await client.connect();
  try {
    const { rows } = await client.query<{ id: number }>(
      'SELECT id FROM tipo_asignacion_ip WHERE nombre = $1',
      [nombre],
    );
    return rows.map((r) => r.id);
  } finally {
    await client.end();
  }
}

async function sistemasConNombre(nombre: string): Promise<number[]> {
  const client = adminClient();
  await client.connect();
  try {
    const { rows } = await client.query<{ id: number }>(
      'SELECT id FROM sistema_operativo WHERE nombre = $1',
      [nombre],
    );
    return rows.map((r) => r.id);
  } finally {
    await client.end();
  }
}

async function fortisConNombre(nombre: string): Promise<number[]> {
  const client = adminClient();
  await client.connect();
  try {
    const { rows } = await client.query<{ id: number }>('SELECT id FROM forti WHERE nombre = $1', [
      nombre,
    ]);
    return rows.map((r) => r.id);
  } finally {
    await client.end();
  }
}

const post = (token: string | undefined, path: string, body: unknown) =>
  send(path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { cookie: `${SESSION_COOKIE}=${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
const fields = (answer: Answer) => (answer.json as { fields?: Record<string, string> }).fields;

const valido = (extra: Record<string, unknown> = {}) => ({
  nombre: 'Red API HU-07',
  forti: { nombre: 'Forti API HU-07' },
  activo: true,
  ...extra,
});

describe('who can enter', () => {
  it('asks for a session', async () => {
    for (const entidad of ['red', 'vlan', 'ip', 'host_fisico', 'servidor_virtual', 'proyecto']) {
      expect((await post(undefined, `inventario/${entidad}`, valido())).status, entidad).toBe(401);
    }
  });

  it('refuses the programador before reading the body', async () => {
    for (const entidad of ['red', 'vlan', 'ip', 'host_fisico', 'servidor_virtual', 'proyecto']) {
      const answer = await post(tokens['programador'], `inventario/${entidad}`, valido());
      expect(answer.status, entidad).toBe(403);
      expect(code(answer)).toBe('forbidden');
    }
  });

  it.each(['servicio', 'RED', 'red%20'])('a kind without alta («%s») is a 404', async (entidad) => {
    const answer = await post(tokens['dba'], `inventario/${entidad}`, valido());
    expect(answer.status).toBe(404);
    expect(code(answer)).toBe('not_found');
  });
});

describe('what is not valid is a 400 that names each field', () => {
  it('an empty body', async () => {
    const answer = await post(tokens['dba'], 'inventario/red', {});
    expect(answer.status).toBe(400);
    expect(code(answer)).toBe('invalid_request');
    expect(Object.keys(fields(answer)!).sort()).toEqual(['activo', 'forti', 'nombre']);
  });

  it('a VLAN also needs its red', async () => {
    const answer = await post(tokens['admin'], 'inventario/vlan', valido());
    expect(answer.status).toBe(400);
    expect(fields(answer)).toEqual({ redId: 'Elige una red de la lista.' });
  });

  it('nothing is created by a request that is refused', async () => {
    await post(
      tokens['dba'],
      'inventario/red',
      valido({ forti: { nombre: 'Forti rechazado HU-07' }, segmentoCidr: 'x' }),
    );
    expect(await fortisConNombre('Forti rechazado HU-07')).toEqual([]);
  });
});

describe('an alta that works, and one that fails', () => {
  it('201 with the id of the red, then of its VLAN; the forti is added once', async () => {
    const red = await post(tokens['dba'], 'inventario/red', valido());
    expect(red.status).toBe(201);
    const redId = (red.json as { id: number }).id;
    creados.redes.push(redId);
    const fortis = await fortisConNombre('Forti API HU-07');
    expect(fortis).toHaveLength(1);
    creados.fortis.push(...fortis);

    const vlan = await post(tokens['admin'], 'inventario/vlan', {
      nombre: 'VLAN API HU-07',
      forti: { id: fortis[0] },
      redId,
      puertaEnlace: '10.7.7.1',
      segmentoCidr: '10.7.7.0/24',
      activo: false,
    });
    expect(vlan.status).toBe(201);
    creados.vlans.push((vlan.json as { id: number }).id);

    // and they can be read back with the detail of HU-17
    const detalle = await get(tokens['dba'], `inventario/vlan/${(vlan.json as { id: number }).id}`);
    expect(detalle.status).toBe(200);
    expect(detalle.json).toMatchObject({ titulo: 'VLAN API HU-07', estado: 'inactivo' });
  });

  it('a repeated name is a 409 under «nombre», and the forti that came with it is not added', async () => {
    const answer = await post(
      tokens['dba'],
      'inventario/red',
      valido({ nombre: 'red api hu-07', forti: { nombre: 'Forti que no debe quedar HU-07' } }),
    );
    expect(answer.status).toBe(409);
    expect(code(answer)).toBe('nombre_duplicado');
    expect(fields(answer)).toEqual({ nombre: 'Ya existe una red vigente con ese nombre.' });
    expect(await fortisConNombre('Forti que no debe quedar HU-07')).toEqual([]);
  });
});

const ipValida = (vlanId: number, extra: Record<string, unknown> = {}) => ({
  direccion: '10.88.1.5',
  vlanId,
  nombre: 'Impresora API HU-08',
  tipoAsignacion: { nombre: 'Tipo API HU-08' },
  activo: true,
  ...extra,
});

describe('the alta of an IP', () => {
  let vlanId: number;

  beforeAll(async () => {
    const red = await post(
      tokens['dba'],
      'inventario/red',
      valido({ nombre: 'Red de IP API HU-08' }),
    );
    creados.redes.push((red.json as { id: number }).id);
    creados.fortis.push(...(await fortisConNombre('Forti API HU-07')));
    const vlan = await post(tokens['dba'], 'inventario/vlan', {
      nombre: 'VLAN de IP API HU-08',
      forti: { nombre: 'Forti API HU-07' },
      redId: (red.json as { id: number }).id,
      activo: true,
    });
    vlanId = (vlan.json as { id: number }).id;
    creados.vlans.push(vlanId);
  });

  it('an empty body names every field that is missing', async () => {
    const answer = await post(tokens['dba'], 'inventario/ip', {});
    expect(answer.status).toBe(400);
    expect(Object.keys(fields(answer)!).sort()).toEqual([
      'activo',
      'direccion',
      'tipoAsignacion',
      'vlanId',
    ]);
  });

  it('a request that is refused leaves nothing, not even the type that came with it', async () => {
    const answer = await post(
      tokens['dba'],
      'inventario/ip',
      ipValida(vlanId, {
        direccion: '10.88.1',
        tipoAsignacion: { nombre: 'Tipo rechazado HU-08' },
      }),
    );
    expect(answer.status).toBe(400);
    expect(fields(answer)).toEqual({
      direccion: 'Escribe una dirección válida, por ejemplo 192.0.2.1.',
    });
    expect(await tiposConNombre('Tipo rechazado HU-08')).toEqual([]);
  });

  it('201 with the id; the type that was typed is added once and the IP can be read back', async () => {
    const answer = await post(tokens['dba'], 'inventario/ip', ipValida(vlanId));
    expect(answer.status).toBe(201);
    const id = (answer.json as { id: number }).id;
    creados.ips.push(id);
    const tipos = await tiposConNombre('Tipo API HU-08');
    expect(tipos).toHaveLength(1);
    creados.tipos.push(...tipos);

    const detalle = await get(tokens['dba'], `inventario/ip/${id}`);
    expect(detalle.status).toBe(200);
    expect(detalle.json).toMatchObject({ titulo: '10.88.1.5', estado: 'activo' });
  });

  it('a repeated address is a 409 under «direccion», and the type that came with it is not added', async () => {
    const answer = await post(
      tokens['admin'],
      'inventario/ip',
      ipValida(vlanId, { tipoAsignacion: { nombre: 'Tipo que no debe quedar HU-08' } }),
    );
    expect(answer.status).toBe(409);
    expect(code(answer)).toBe('nombre_duplicado');
    expect(fields(answer)).toEqual({ direccion: 'Ya existe una IP vigente con esa dirección.' });
    expect(await tiposConNombre('Tipo que no debe quedar HU-08')).toEqual([]);
  });

  it('a VLAN that does not exist is a 400 under «vlanId»', async () => {
    const answer = await post(
      tokens['dba'],
      'inventario/ip',
      ipValida(2_000_000_000, { direccion: '10.88.1.6' }),
    );
    expect(answer.status).toBe(400);
    expect(fields(answer)).toEqual({ vlanId: 'Elige una VLAN que exista.' });
  });

  it('the new IP is in the listing of IP, free, with its type', async () => {
    const answer = await get(tokens['dba'], 'listados/ip?buscar=10.88.1.5&disponibilidad=libre');
    expect(answer.status).toBe(200);
    expect(JSON.stringify(answer.json)).toContain('10.88.1.5');
  });
});

describe('the alta of a host físico', () => {
  let ipId: number;

  beforeAll(async () => {
    const red = await post(
      tokens['dba'],
      'inventario/red',
      valido({ nombre: 'Red de host API HU-09' }),
    );
    creados.redes.push((red.json as { id: number }).id);
    creados.fortis.push(...(await fortisConNombre('Forti API HU-07')));
    const vlan = await post(tokens['dba'], 'inventario/vlan', {
      nombre: 'VLAN de host API HU-09',
      forti: { nombre: 'Forti API HU-07' },
      redId: (red.json as { id: number }).id,
      activo: true,
    });
    creados.vlans.push((vlan.json as { id: number }).id);
    const tiposAntes = await tiposConNombre('Host físico');
    const ip = await post(tokens['dba'], 'inventario/ip', {
      direccion: '10.99.9.9',
      vlanId: (vlan.json as { id: number }).id,
      tipoAsignacion: { nombre: 'Host físico' },
      activo: true,
    });
    ipId = (ip.json as { id: number }).id;
    creados.ips.push(ipId);
    // «Host físico» is in the seeds; if this alta had to add it, it is removed with the rest
    const tiposDespues = await tiposConNombre('Host físico');
    creados.tipos.push(...tiposDespues.filter((id) => !tiposAntes.includes(id)));
  });

  const hostValido = (extra: Record<string, unknown> = {}) => ({
    nombre: 'host-api.hu09.test',
    ubicacion: 'Sala 2',
    activo: true,
    ...extra,
  });

  it('an empty body names the fields that are missing', async () => {
    const answer = await post(tokens['dba'], 'inventario/host_fisico', {});
    expect(answer.status).toBe(400);
    expect(Object.keys(fields(answer)!).sort()).toEqual(['activo', 'nombre']);
  });

  it('only the IP that are free and of its type are offered, and not to the programador', async () => {
    const offered = await get(tokens['dba'], 'sugerencias?entidad=ip_para_host&q=10.99.9');
    expect(offered.status).toBe(200);
    expect(offered.json).toEqual([{ id: ipId, valor: '10.99.9.9' }]);
    expect((await get(tokens['admin'], 'sugerencias?entidad=ip_para_host&q=10.99.9')).status).toBe(
      200,
    );
    const refusedAnswer = await get(tokens['programador'], 'sugerencias?entidad=ip_para_host&q=10');
    expect(refusedAnswer.status).toBe(403);
  });

  it('a request that is refused leaves nothing', async () => {
    const answer = await post(
      tokens['dba'],
      'inventario/host_fisico',
      hostValido({ ipId: 2_000_000_000 }),
    );
    expect(answer.status).toBe(400);
    expect(fields(answer)).toEqual({ ipId: 'Elige una IP que exista.' });
  });

  it('201 with the id, the IP taken, and the host can be read back with its IP', async () => {
    const answer = await post(tokens['dba'], 'inventario/host_fisico', hostValido({ ipId }));
    expect(answer.status).toBe(201);
    const id = (answer.json as { id: number }).id;
    creados.hosts.push(id);
    const detalle = await get(tokens['dba'], `inventario/host_fisico/${id}`);
    expect(detalle.status).toBe(200);
    expect(detalle.json).toMatchObject({ titulo: 'host-api.hu09.test', estado: 'activo' });
    // and the IP is not offered anymore
    expect((await get(tokens['dba'], 'sugerencias?entidad=ip_para_host&q=10.99.9')).json).toEqual(
      [],
    );
  });

  it('the same IP in another host is a 409 under «ipId»', async () => {
    const answer = await post(
      tokens['admin'],
      'inventario/host_fisico',
      hostValido({ nombre: 'otro-host.hu09.test', ipId }),
    );
    expect(answer.status).toBe(409);
    expect(code(answer)).toBe('nombre_duplicado');
    expect(fields(answer)).toEqual({ ipId: 'Esa IP ya está asignada a otro host físico.' });
  });

  it('a repeated name is a 409 under «nombre»', async () => {
    const answer = await post(
      tokens['dba'],
      'inventario/host_fisico',
      hostValido({ nombre: 'HOST-API.hu09.test' }),
    );
    expect(answer.status).toBe(409);
    expect(fields(answer)).toEqual({ nombre: 'Ya existe un host físico vigente con ese nombre.' });
  });
});

describe('the alta of a servidor virtual', () => {
  let hostId: number;
  let ipId: number;
  let ipHostId: number;

  beforeAll(async () => {
    const red = await post(
      tokens['dba'],
      'inventario/red',
      valido({ nombre: 'Red de VM API HU-10' }),
    );
    creados.redes.push((red.json as { id: number }).id);
    creados.fortis.push(...(await fortisConNombre('Forti API HU-07')));
    const vlan = await post(tokens['dba'], 'inventario/vlan', {
      nombre: 'VLAN de VM API HU-10',
      forti: { nombre: 'Forti API HU-07' },
      redId: (red.json as { id: number }).id,
      activo: true,
    });
    const vlanId = (vlan.json as { id: number }).id;
    creados.vlans.push(vlanId);
    const tiposAntes = [
      ...(await tiposConNombre('Servidor virtual')),
      ...(await tiposConNombre('Host físico')),
    ];
    const ip = await post(tokens['dba'], 'inventario/ip', {
      direccion: '10.99.10.10',
      vlanId,
      tipoAsignacion: { nombre: 'Servidor virtual' },
      activo: true,
    });
    ipId = (ip.json as { id: number }).id;
    const ipHost = await post(tokens['dba'], 'inventario/ip', {
      direccion: '10.99.10.20',
      vlanId,
      tipoAsignacion: { nombre: 'Host físico' },
      activo: true,
    });
    ipHostId = (ipHost.json as { id: number }).id;
    creados.ips.push(ipId, ipHostId);
    // the types are in the seeds; if the altas had to add them, they are removed with the rest
    const tiposDespues = [
      ...(await tiposConNombre('Servidor virtual')),
      ...(await tiposConNombre('Host físico')),
    ];
    creados.tipos.push(...tiposDespues.filter((id) => !tiposAntes.includes(id)));
    const host = await post(tokens['dba'], 'inventario/host_fisico', {
      nombre: 'host-de-vm.hu10.test',
      activo: true,
    });
    hostId = (host.json as { id: number }).id;
    creados.hosts.push(hostId);
  });

  const vmValida = (extra: Record<string, unknown> = {}) => ({
    nombre: 'vm-api-01.hu10.test',
    hostFisicoId: hostId,
    cpu: 4,
    memoriaGb: 8.5,
    activo: true,
    ...extra,
  });

  it('an empty body names the fields that are missing', async () => {
    const answer = await post(tokens['dba'], 'inventario/servidor_virtual', {});
    expect(answer.status).toBe(400);
    expect(Object.keys(fields(answer)!).sort()).toEqual(['activo', 'hostFisicoId', 'nombre']);
  });

  it('only the IP that are free and of its type are offered, and not to the programador', async () => {
    const offered = await get(
      tokens['dba'],
      'sugerencias?entidad=ip_para_servidor_virtual&q=10.99.10',
    );
    expect(offered.status).toBe(200);
    expect(offered.json).toEqual([{ id: ipId, valor: '10.99.10.10' }]);
    const deHost = await get(tokens['dba'], 'sugerencias?entidad=ip_para_host&q=10.99.10');
    expect(deHost.json).toEqual([{ id: ipHostId, valor: '10.99.10.20' }]);
    const denied = await get(
      tokens['programador'],
      'sugerencias?entidad=ip_para_servidor_virtual&q=10',
    );
    expect(denied.status).toBe(403);
  });

  it('a request that is refused leaves nothing, not even the catalog value that came with it', async () => {
    const answer = await post(
      tokens['dba'],
      'inventario/servidor_virtual',
      vmValida({ cpu: 0, sistemaOperativo: { nombre: 'SO rechazado HU-10' } }),
    );
    expect(answer.status).toBe(400);
    expect(fields(answer)).toEqual({ cpu: 'La CPU debe ser mayor que 0.' });
    expect(await sistemasConNombre('SO rechazado HU-10')).toEqual([]);
  });

  it('201 with the id, the IP taken and the new catalog value added once', async () => {
    const answer = await post(
      tokens['dba'],
      'inventario/servidor_virtual',
      vmValida({
        ipId,
        sistemaOperativo: { nombre: 'SO API HU-10' },
        migrarNube: true,
      }),
    );
    expect(answer.status).toBe(201);
    const id = (answer.json as { id: number }).id;
    creados.servidores.push(id);
    const sistemas = await sistemasConNombre('SO API HU-10');
    expect(sistemas).toHaveLength(1);
    creados.sistemas.push(...sistemas);

    const detalle = await get(tokens['dba'], `inventario/servidor_virtual/${id}`);
    expect(detalle.status).toBe(200);
    expect(detalle.json).toMatchObject({ titulo: 'vm-api-01.hu10.test', estado: 'activo' });
    // the IP is not offered anymore
    expect(
      (await get(tokens['dba'], 'sugerencias?entidad=ip_para_servidor_virtual&q=10.99.10')).json,
    ).toEqual([]);
  });

  it('the host lists the virtual server, and the IP says who has it', async () => {
    const host = await get(tokens['dba'], `inventario/host_fisico/${hostId}`);
    expect(JSON.stringify(host.json)).toContain('vm-api-01.hu10.test');
    const ip = await get(tokens['dba'], `inventario/ip/${ipId}`);
    expect(JSON.stringify(ip.json)).toContain('vm-api-01.hu10.test');
  });

  it('the same IP in another virtual server is a 409 under «ipId»', async () => {
    const answer = await post(
      tokens['admin'],
      'inventario/servidor_virtual',
      vmValida({ nombre: 'vm-api-02.hu10.test', ipId }),
    );
    expect(answer.status).toBe(409);
    expect(code(answer)).toBe('nombre_duplicado');
    expect(fields(answer)).toEqual({ ipId: 'Esa IP ya está asignada a otro servidor virtual.' });
  });

  it('the IP of a host is not for a virtual server: 400 under «ipId»', async () => {
    const answer = await post(
      tokens['dba'],
      'inventario/servidor_virtual',
      vmValida({ nombre: 'vm-api-03.hu10.test', ipId: ipHostId }),
    );
    expect(answer.status).toBe(400);
    expect(fields(answer)).toEqual({ ipId: 'Esa IP no es de tipo servidor virtual.' });
  });

  it('a repeated name is a 409 under «nombre»', async () => {
    const answer = await post(
      tokens['dba'],
      'inventario/servidor_virtual',
      vmValida({ nombre: 'VM-API-01.hu10.test' }),
    );
    expect(answer.status).toBe(409);
    expect(fields(answer)).toEqual({
      nombre: 'Ya existe un servidor virtual vigente con ese nombre.',
    });
  });

  it('a host that does not exist is a 400 under «hostFisicoId»', async () => {
    const answer = await post(
      tokens['dba'],
      'inventario/servidor_virtual',
      vmValida({ nombre: 'vm-api-04.hu10.test', hostFisicoId: 2_000_000_000 }),
    );
    expect(answer.status).toBe(400);
    expect(fields(answer)).toEqual({ hostFisicoId: 'Elige un host físico que exista.' });
  });
});

describe('the walk of H4: red → VLAN → IP → host → virtual server', () => {
  it('every detail leads to the next, and back', async () => {
    const dba = tokens['dba'];
    const red = await post(dba, 'inventario/red', valido({ nombre: 'Red del recorrido HU-10' }));
    const redId = (red.json as { id: number }).id;
    creados.redes.push(redId);
    const vlan = await post(dba, 'inventario/vlan', {
      nombre: 'VLAN del recorrido HU-10',
      forti: { nombre: 'Forti API HU-07' },
      redId,
      activo: true,
    });
    const vlanId = (vlan.json as { id: number }).id;
    creados.vlans.push(vlanId);
    const ip = await post(dba, 'inventario/ip', {
      direccion: '10.99.11.11',
      vlanId,
      tipoAsignacion: { nombre: 'Servidor virtual' },
      activo: true,
    });
    const ipId = (ip.json as { id: number }).id;
    creados.ips.push(ipId);
    const host = await post(dba, 'inventario/host_fisico', {
      nombre: 'host-recorrido.hu10.test',
      activo: true,
    });
    const hostId = (host.json as { id: number }).id;
    creados.hosts.push(hostId);
    const vm = await post(dba, 'inventario/servidor_virtual', {
      nombre: 'vm-recorrido.hu10.test',
      hostFisicoId: hostId,
      ipId,
      activo: true,
    });
    expect(vm.status).toBe(201);
    const vmId = (vm.json as { id: number }).id;
    creados.servidores.push(vmId);

    type Relaciones = { relaciones: Record<string, { registros: { id: number }[] }> };
    const relacionadas = async (entidad: string, id: number, clave: string) =>
      ((await get(dba, `inventario/${entidad}/${id}`)).json as Relaciones).relaciones[clave]!
        .registros;

    expect((await relacionadas('red', redId, 'vlans')).map((r) => r.id)).toContain(vlanId);
    expect((await relacionadas('vlan', vlanId, 'ips')).map((r) => r.id)).toContain(ipId);
    expect((await relacionadas('ip', ipId, 'equipo')).map((r) => r.id)).toEqual([vmId]);
    expect((await relacionadas('servidor_virtual', vmId, 'host_fisico')).map((r) => r.id)).toEqual([
      hostId,
    ]);
    expect(
      (await relacionadas('host_fisico', hostId, 'servidores_virtuales')).map((r) => r.id),
    ).toEqual([vmId]);
    expect((await relacionadas('servidor_virtual', vmId, 'ip')).map((r) => r.id)).toEqual([ipId]);
  });
});
