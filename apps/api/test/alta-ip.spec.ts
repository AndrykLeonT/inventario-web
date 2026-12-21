// The alta of an IP (HU-08, D-122) with the real database and its real roles. Every test builds its data inside a
// transaction that ends in ROLLBACK and asks AltaService over it. A statement that the database rejects aborts the
// transaction, so the test that provokes one ends with it.
import { afterAll, describe, expect, it } from 'vitest';
import type { AltaIpInput } from '@inventario/shared';
import type { SessionUser } from '../src/auth/session.service.js';
import { FieldsException } from '../src/errors/fields.exception.js';
import { AltaService } from '../src/inventario/alta/alta.service.js';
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

/** A red with a VLAN and a type of assignment, which is what an IP needs. */
async function base(service: AltaService, tx: Tx) {
  await actAs(tx, 'rol_administrador', 1);
  const forti = await tx.forti.create({ data: { nombre: 'Forti HU-08' } });
  const tipo = await tx.tipo_asignacion_ip.create({ data: { nombre: 'Tipo HU-08' } });
  const { id: redId } = await service.crear(DBA, {
    entidad: 'red',
    datos: { nombre: 'Red HU-08', forti: { id: forti.id }, activo: true },
  });
  const { id: vlanId } = await service.crear(DBA, {
    entidad: 'vlan',
    datos: { nombre: 'VLAN HU-08', forti: { id: forti.id }, redId, activo: true },
  });
  return { forti, tipo, vlanId };
}

const ip = (extra: Partial<AltaIpInput> & Pick<AltaIpInput, 'vlanId' | 'tipoAsignacion'>) => ({
  entidad: 'ip' as const,
  datos: { direccion: '10.8.1.10', activo: true, ...extra } as AltaIpInput,
});

const historial = (tx: Tx, tabla: string, registroId: number) =>
  tx.$queryRaw<{ accion: string; cambio_id: string; usuario_id: number }[]>`
    SELECT accion::text AS accion, cambio_id::text AS cambio_id, usuario_id
      FROM historial_cambios WHERE tabla = ${tabla} AND registro_id = ${registroId} ORDER BY id`;

describe('an IP', () => {
  it('is created with its VLAN and the type that was chosen, and the history says who made it', async () => {
    await conServicio(async (service, tx) => {
      const { tipo, vlanId } = await base(service, tx);
      const { id } = await service.crear(
        DBA,
        ip({
          vlanId,
          tipoAsignacion: { id: tipo.id },
          nombre: 'Impresora de contabilidad',
          notas: 'Reservada',
        }),
      );
      expect(await tx.ip.findUniqueOrThrow({ where: { id } })).toMatchObject({
        direccion: '10.8.1.10',
        vlan_id: vlanId,
        tipo_asignacion_id: tipo.id,
        nombre: 'Impresora de contabilidad',
        notas: 'Reservada',
        estado: 'activo',
        eliminado_en: null,
        creado_por_id: 1,
      });
      expect(await historial(tx, 'ip', id)).toEqual([
        expect.objectContaining({ accion: 'crear', usuario_id: 1 }),
      ]);
    });
  });

  it('can be created inactive and without a name or notes, which stay empty', async () => {
    await conServicio(async (service, tx) => {
      const { tipo, vlanId } = await base(service, tx);
      const { id } = await service.crear(
        DBA,
        ip({ vlanId, tipoAsignacion: { id: tipo.id }, activo: false }),
      );
      expect(await tx.ip.findUniqueOrThrow({ where: { id } })).toMatchObject({
        estado: 'inactivo',
        nombre: null,
        notas: null,
      });
    });
  });

  it('the administrador can too', async () => {
    await conServicio(async (service, tx) => {
      const { tipo, vlanId } = await base(service, tx);
      const { id } = await service.crear(
        actor('administrador'),
        ip({ vlanId, tipoAsignacion: { id: tipo.id } }),
      );
      expect(id).toBeGreaterThan(0);
    });
  });

  it('is not assigned to any equipment by its alta: it stays free', async () => {
    await conServicio(async (service, tx) => {
      const { tipo, vlanId } = await base(service, tx);
      const { id } = await service.crear(DBA, ip({ vlanId, tipoAsignacion: { id: tipo.id } }));
      expect(await tx.servidor_virtual.count({ where: { ip_id: id } })).toBe(0);
      expect(await tx.host_fisico.count({ where: { ip_id: id } })).toBe(0);
    });
  });
});

describe('the type of assignment', () => {
  it('one that is typed and does not exist is added in the same save', async () => {
    await conServicio(async (service, tx) => {
      const { vlanId } = await base(service, tx);
      const { id } = await service.crear(
        DBA,
        ip({ vlanId, tipoAsignacion: { nombre: 'Cámara de seguridad HU-08' } }),
      );
      const creada = await tx.ip.findUniqueOrThrow({ where: { id } });
      const tipo = await tx.tipo_asignacion_ip.findUniqueOrThrow({
        where: { id: creada.tipo_asignacion_id },
      });
      expect(tipo).toMatchObject({ nombre: 'Cámara de seguridad HU-08', activo: true });
      // the type and the IP are one save in the history
      const deLaIp = await historial(tx, 'ip', id);
      const delTipo = await historial(tx, 'tipo_asignacion_ip', tipo.id);
      expect(delTipo).toHaveLength(1);
      expect(delTipo[0]!.cambio_id).toBe(deLaIp[0]!.cambio_id);
    });
  });

  it('a name that already exists, with other capitals, accents or spaces, uses that one', async () => {
    await conServicio(async (service, tx) => {
      const { tipo, vlanId } = await base(service, tx);
      const antes = await tx.tipo_asignacion_ip.count();
      const { id } = await service.crear(
        DBA,
        ip({ vlanId, tipoAsignacion: { nombre: '  TIPO  hu-08 ' } }),
      );
      expect((await tx.ip.findUniqueOrThrow({ where: { id } })).tipo_asignacion_id).toBe(tipo.id);
      expect(await tx.tipo_asignacion_ip.count()).toBe(antes);
    });
  });

  it('one that is inactive is not used, by id or by name', async () => {
    await conServicio(async (service, tx) => {
      const { vlanId } = await base(service, tx);
      const apagado = await tx.tipo_asignacion_ip.create({
        data: { nombre: 'Apagado HU-08', activo: false },
      });
      for (const tipoAsignacion of [{ id: apagado.id }, { nombre: 'apagado hu-08' }]) {
        const { status, fields } = await refused(
          service.crear(DBA, ip({ vlanId, tipoAsignacion })),
        );
        expect(status).toBe(400);
        expect(fields).toEqual({ tipoAsignacion: 'Ese tipo de asignación está desactivado.' });
      }
    });
  });

  it('an id that does not exist is refused', async () => {
    await conServicio(async (service, tx) => {
      const { vlanId } = await base(service, tx);
      const { status, fields } = await refused(
        service.crear(DBA, ip({ vlanId, tipoAsignacion: { id: 2_000_000_000 } })),
      );
      expect(status).toBe(400);
      expect(fields).toEqual({ tipoAsignacion: 'Elige un tipo de asignación de la lista.' });
    });
  });
});

describe('an address that is taken', () => {
  it('409 under «direccion»', async () => {
    await conServicio(async (service, tx) => {
      const { tipo, vlanId } = await base(service, tx);
      await service.crear(DBA, ip({ vlanId, tipoAsignacion: { id: tipo.id } }));
      const { status, code, fields } = await refused(
        service.crear(DBA, ip({ vlanId, tipoAsignacion: { id: tipo.id } })),
      );
      expect(status).toBe(409);
      expect(code).toBe('nombre_duplicado');
      expect(fields).toEqual({ direccion: 'Ya existe una IP vigente con esa dirección.' });
    });
  });

  it('the address of one that was eliminated is free again', async () => {
    await conServicio(async (service, tx) => {
      const { tipo, vlanId } = await base(service, tx);
      const { id } = await service.crear(DBA, ip({ vlanId, tipoAsignacion: { id: tipo.id } }));
      await tx.ip.update({ where: { id }, data: { eliminado_en: new Date() } });
      const otra = await service.crear(DBA, ip({ vlanId, tipoAsignacion: { id: tipo.id } }));
      expect(otra.id).not.toBe(id);
    });
  });

  it('the same address in another VLAN is the same address: it is refused', async () => {
    await conServicio(async (service, tx) => {
      const { forti, tipo, vlanId } = await base(service, tx);
      const { id: redId } = await service.crear(DBA, {
        entidad: 'red',
        datos: { nombre: 'Otra red HU-08', forti: { id: forti.id }, activo: true },
      });
      const { id: otraVlan } = await service.crear(DBA, {
        entidad: 'vlan',
        datos: { nombre: 'Otra VLAN HU-08', forti: { id: forti.id }, redId, activo: true },
      });
      await service.crear(DBA, ip({ vlanId, tipoAsignacion: { id: tipo.id } }));
      const { status } = await refused(
        service.crear(DBA, ip({ vlanId: otraVlan, tipoAsignacion: { id: tipo.id } })),
      );
      expect(status).toBe(409);
    });
  });
});

describe('the VLAN', () => {
  it('one that does not exist is refused', async () => {
    await conServicio(async (service, tx) => {
      const { tipo } = await base(service, tx);
      const { status, fields } = await refused(
        service.crear(DBA, ip({ vlanId: 2_000_000_000, tipoAsignacion: { id: tipo.id } })),
      );
      expect(status).toBe(400);
      expect(fields).toEqual({ vlanId: 'Elige una VLAN que exista.' });
    });
  });

  it('one that was eliminated is refused', async () => {
    await conServicio(async (service, tx) => {
      const { tipo, vlanId } = await base(service, tx);
      await tx.vlan.update({ where: { id: vlanId }, data: { eliminado_en: new Date() } });
      const { fields } = await refused(
        service.crear(DBA, ip({ vlanId, tipoAsignacion: { id: tipo.id } })),
      );
      expect(fields).toEqual({ vlanId: 'Elige una VLAN que exista.' });
    });
  });
});

describe('who can create', () => {
  it('the programador is refused by the database itself: it has no write on the inventory', async () => {
    await conServicio(async (service, tx) => {
      const { tipo, vlanId } = await base(service, tx);
      const error = await service
        .crear(actor('programador'), ip({ vlanId, tipoAsignacion: { id: tipo.id } }))
        .then(
          () => undefined,
          (e: unknown) => e,
        );
      expect(error).toBeDefined();
      expect(databaseError(error).message).toMatch(/permission denied/i);
    });
  });
});
