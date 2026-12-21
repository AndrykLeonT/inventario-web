// The alta of a host físico (HU-09, D-123) with the real database and its real roles. Every test builds its data inside a
// transaction that ends in ROLLBACK and asks AltaService over it. A statement that the database rejects aborts the
// transaction, so the test that provokes one ends with it.
import { afterAll, describe, expect, it } from 'vitest';
import type { AltaHostInput } from '@inventario/shared';
import type { SessionUser } from '../src/auth/session.service.js';
import { FieldsException } from '../src/errors/fields.exception.js';
import { AltaService } from '../src/inventario/alta/alta.service.js';
import { consultaSugerencias, FUENTES } from '../src/sugerencias/fuentes.js';
import {
  actAs,
  closeDatabase,
  databaseError,
  inRollback,
  transactionOver,
  type Tx,
} from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;
const actor = (rol: SessionUser['rol']): SessionUser => ({ usuarioId: 1, rol }) as SessionUser;
const DBA = actor('trabajador');

const conServicio = <T>(fn: (service: AltaService, tx: Tx) => Promise<T>) =>
  inRollback(ADMIN, async (tx) => fn(new AltaService(transactionOver(tx)), tx));

/** What a failed alta says: the status, the code and the message of each field. */
async function refused(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(FieldsException);
  const { code, fields } = error as FieldsException;
  return { status: (error as FieldsException).getStatus(), code, fields };
}

const host = (extra: Partial<AltaHostInput> = {}) => ({
  entidad: 'host_fisico' as const,
  datos: { nombre: 'host-01.hu09.test', activo: true, ...extra } as AltaHostInput,
});

/** A VLAN with the types «Host físico» (the one of the seeds, or a new one) and «Usuario», and an IP of each. */
async function base(service: AltaService, tx: Tx) {
  await actAs(tx, 'rol_administrador', 1);
  const forti = await tx.forti.create({ data: { nombre: 'Forti HU-09' } });
  const { id: redId } = await service.crear(DBA, {
    entidad: 'red',
    datos: { nombre: 'Red HU-09', forti: { id: forti.id }, activo: true },
  });
  const { id: vlanId } = await service.crear(DBA, {
    entidad: 'vlan',
    datos: { nombre: 'VLAN HU-09', forti: { id: forti.id }, redId, activo: true },
  });
  const tipos = await tx.tipo_asignacion_ip.findMany({ select: { id: true, nombre: true } });
  const tipoHost =
    tipos.find((t) => t.nombre === 'Host físico') ??
    (await tx.tipo_asignacion_ip.create({ data: { nombre: 'Host físico' } }));
  const tipoUsuario =
    tipos.find((t) => t.nombre === 'Usuario') ??
    (await tx.tipo_asignacion_ip.create({ data: { nombre: 'Usuario' } }));
  const ip = (direccion: string, tipoId: number) =>
    service
      .crear(DBA, {
        entidad: 'ip',
        datos: { direccion, vlanId, tipoAsignacion: { id: tipoId }, activo: true },
      })
      .then((r) => r.id);
  return {
    vlanId,
    ipHost: await ip('10.9.1.10', tipoHost.id),
    ipHost2: await ip('10.9.1.11', tipoHost.id),
    ipUsuario: await ip('10.9.1.20', tipoUsuario.id),
  };
}

const historial = (tx: Tx, tabla: string, registroId: number) =>
  tx.$queryRaw<{ accion: string; usuario_id: number }[]>`
    SELECT accion::text AS accion, usuario_id
      FROM historial_cambios WHERE tabla = ${tabla} AND registro_id = ${registroId} ORDER BY id`;

/** The addresses that the host form offers for what is typed. */
const sugeridas = (tx: Tx, texto = '') =>
  tx
    .$queryRaw<{ valor: string }[]>(consultaSugerencias(FUENTES.ip_para_host, texto, 20))
    .then((rows) => rows.map((r) => r.valor));

describe('a host', () => {
  it('is created with its IP, its location and its notes, and the history says who made it', async () => {
    await conServicio(async (service, tx) => {
      const { ipHost } = await base(service, tx);
      const { id } = await service.crear(
        DBA,
        host({
          descripcion: 'Principal',
          ipId: ipHost,
          ubicacion: 'Sala 2, rack 4',
          notas: 'Revisar',
        }),
      );
      expect(await tx.host_fisico.findUniqueOrThrow({ where: { id } })).toMatchObject({
        nombre: 'host-01.hu09.test',
        descripcion: 'Principal',
        ip_id: ipHost,
        ubicacion: 'Sala 2, rack 4',
        notas: 'Revisar',
        estado: 'activo',
        eliminado_en: null,
        creado_por_id: 1,
      });
      expect(await historial(tx, 'host_fisico', id)).toEqual([
        expect.objectContaining({ accion: 'crear', usuario_id: 1 }),
      ]);
    });
  });

  it('can be created inactive and without IP, location or notes, which stay empty', async () => {
    await conServicio(async (service, tx) => {
      const { id } = await service.crear(DBA, host({ activo: false }));
      expect(await tx.host_fisico.findUniqueOrThrow({ where: { id } })).toMatchObject({
        estado: 'inactivo',
        ip_id: null,
        ubicacion: null,
        descripcion: null,
        notas: null,
      });
    });
  });

  it('the administrador can too', async () => {
    await conServicio(async (service) => {
      expect((await service.crear(actor('administrador'), host())).id).toBeGreaterThan(0);
    });
  });
});

describe('the name', () => {
  it('a name already taken is a 409 under «nombre», even with other capitals, accents or spaces', async () => {
    await conServicio(async (service) => {
      await service.crear(DBA, host({ nombre: 'Host Ñandú' }));
      const { status, code, fields } = await refused(
        service.crear(DBA, host({ nombre: ' host  ñandu ' })),
      );
      expect(status).toBe(409);
      expect(code).toBe('nombre_duplicado');
      expect(fields).toEqual({ nombre: 'Ya existe un host físico vigente con ese nombre.' });
    });
  });

  it('the name of one that was eliminated is free again', async () => {
    await conServicio(async (service, tx) => {
      const { id } = await service.crear(DBA, host());
      await tx.host_fisico.update({ where: { id }, data: { eliminado_en: new Date() } });
      expect((await service.crear(DBA, host())).id).not.toBe(id);
    });
  });
});

describe('the IP', () => {
  it('one that does not exist, or that was eliminated, is refused under «ipId»', async () => {
    await conServicio(async (service, tx) => {
      const { ipHost } = await base(service, tx);
      for (const ipId of [2_000_000_000]) {
        const { status, fields } = await refused(service.crear(DBA, host({ ipId })));
        expect(status).toBe(400);
        expect(fields).toEqual({ ipId: 'Elige una IP que exista.' });
      }
      await tx.ip.update({ where: { id: ipHost }, data: { eliminado_en: new Date() } });
      const { fields } = await refused(service.crear(DBA, host({ ipId: ipHost })));
      expect(fields).toEqual({ ipId: 'Elige una IP que exista.' });
    });
  });

  it('one of another type is refused', async () => {
    await conServicio(async (service, tx) => {
      const { ipUsuario } = await base(service, tx);
      const { status, fields } = await refused(service.crear(DBA, host({ ipId: ipUsuario })));
      expect(status).toBe(400);
      expect(fields).toEqual({ ipId: 'Esa IP no es de tipo host físico.' });
    });
  });

  it('one that another host has is a 409 under «ipId»', async () => {
    await conServicio(async (service, tx) => {
      const { ipHost } = await base(service, tx);
      await service.crear(DBA, host({ ipId: ipHost }));
      const { status, code, fields } = await refused(
        service.crear(DBA, host({ nombre: 'otro.hu09.test', ipId: ipHost })),
      );
      expect(status).toBe(409);
      expect(code).toBe('nombre_duplicado');
      expect(fields).toEqual({ ipId: 'Esa IP ya está asignada a otro host físico.' });
    });
  });

  it('one that a virtual server has is a 409 under «ipId»', async () => {
    await conServicio(async (service, tx) => {
      const { ipHost } = await base(service, tx);
      const { id: hostId } = await service.crear(DBA, host({ nombre: 'anfitrion.hu09.test' }));
      await tx.servidor_virtual.create({
        data: { nombre: 'vm-hu09', host_fisico_id: hostId, ip_id: ipHost },
      });
      const { status, fields } = await refused(service.crear(DBA, host({ ipId: ipHost })));
      expect(status).toBe(409);
      expect(fields).toEqual({ ipId: 'Esa IP ya está asignada a un servidor virtual.' });
    });
  });

  it('is free again when the host is eliminated, and another host can take it', async () => {
    await conServicio(async (service, tx) => {
      const { ipHost } = await base(service, tx);
      const { id } = await service.crear(DBA, host({ ipId: ipHost }));
      expect(await sugeridas(tx, '10.9.1.10')).toEqual([]);
      await tx.host_fisico.update({ where: { id }, data: { eliminado_en: new Date() } });
      expect((await tx.host_fisico.findUniqueOrThrow({ where: { id } })).ip_id).toBeNull();
      expect(await sugeridas(tx, '10.9.1.10')).toEqual(['10.9.1.10']);
      const otro = await service.crear(DBA, host({ nombre: 'nuevo.hu09.test', ipId: ipHost }));
      expect((await tx.host_fisico.findUniqueOrThrow({ where: { id: otro.id } })).ip_id).toBe(
        ipHost,
      );
    });
  });
});

describe('the IP that the form offers', () => {
  it('only free ones of the type host físico, current, found by what was typed', async () => {
    await conServicio(async (service, tx) => {
      const { ipHost, ipHost2 } = await base(service, tx);
      expect(await sugeridas(tx, '10.9.1')).toEqual(['10.9.1.10', '10.9.1.11']);
      expect(await sugeridas(tx, '.11')).toEqual(['10.9.1.11']);
      // the one of another type is not offered
      expect(await sugeridas(tx, '10.9.1.20')).toEqual([]);
      // a host takes one: it is not offered anymore; the other stays
      await service.crear(DBA, host({ ipId: ipHost }));
      expect(await sugeridas(tx, '10.9.1')).toEqual(['10.9.1.11']);
      // one that is eliminated is not offered
      await tx.ip.update({ where: { id: ipHost2 }, data: { eliminado_en: new Date() } });
      expect(await sugeridas(tx, '10.9.1')).toEqual([]);
    });
  });

  it('one that a virtual server has is not offered', async () => {
    await conServicio(async (service, tx) => {
      const { ipHost } = await base(service, tx);
      const { id: hostId } = await service.crear(DBA, host({ nombre: 'anfitrion.hu09.test' }));
      await tx.servidor_virtual.create({
        data: { nombre: 'vm-hu09', host_fisico_id: hostId, ip_id: ipHost },
      });
      expect(await sugeridas(tx, '10.9.1.10')).toEqual([]);
    });
  });

  it('an inactive IP is offered: the state of the record is not its availability', async () => {
    await conServicio(async (service, tx) => {
      const { ipHost } = await base(service, tx);
      await tx.ip.update({ where: { id: ipHost }, data: { estado: 'inactivo' } });
      expect(await sugeridas(tx, '10.9.1.10')).toEqual(['10.9.1.10']);
    });
  });
});

describe('who can create', () => {
  it('the programador is refused by the database itself: it has no write on the inventory', async () => {
    await conServicio(async (service) => {
      const error = await service.crear(actor('programador'), host()).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect(error).toBeDefined();
      expect(databaseError(error).message).toMatch(/permission denied/i);
    });
  });
});
