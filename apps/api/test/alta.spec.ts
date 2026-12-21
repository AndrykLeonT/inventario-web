// The alta of a red and a VLAN (HU-07, D-121) with the real database and its real roles. Every test builds its data
// inside a transaction that ends in ROLLBACK and asks AltaService over it. A statement that the database rejects aborts
// the transaction, so the test that provokes one ends with it.
import { afterAll, describe, expect, it } from 'vitest';
import type { AltaRedInput, AltaVlanInput } from '@inventario/shared';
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

const red = (
  extra: Partial<AltaRedInput> & Pick<AltaRedInput, 'forti'>,
): { entidad: 'red'; datos: AltaRedInput } => ({
  entidad: 'red',
  datos: { nombre: 'Red HU-07', activo: true, ...extra },
});
const vlan = (
  extra: Partial<AltaVlanInput> & Pick<AltaVlanInput, 'forti' | 'redId'>,
): { entidad: 'vlan'; datos: AltaVlanInput } => ({
  entidad: 'vlan',
  datos: { nombre: 'VLAN HU-07', activo: true, ...extra },
});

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

const forti = async (tx: Tx, nombre = 'Forti HU-07', activo = true) => {
  await actAs(tx, 'rol_administrador', 1);
  return tx.forti.create({ data: { nombre, activo } });
};

const historial = (tx: Tx, tabla: string, registroId: number) =>
  tx.$queryRaw<{ accion: string; cambio_id: string; usuario_id: number }[]>`
    SELECT accion::text AS accion, cambio_id::text AS cambio_id, usuario_id
      FROM historial_cambios WHERE tabla = ${tabla} AND registro_id = ${registroId} ORDER BY id`;

describe('a red', () => {
  it('is created with the forti that was chosen, and the history says who made it', async () => {
    await conServicio(async (service, tx) => {
      const f = await forti(tx);
      const { id } = await service.crear(
        DBA,
        red({
          forti: { id: f.id },
          descripcion: 'Principal',
          segmentoCidr: '10.7.0.0/16',
          notas: 'Revisar',
        }),
      );
      const creada = await tx.red.findUniqueOrThrow({ where: { id } });
      expect(creada).toMatchObject({
        nombre: 'Red HU-07',
        forti_id: f.id,
        descripcion: 'Principal',
        segmento_cidr: '10.7.0.0/16',
        notas: 'Revisar',
        estado: 'activo',
        eliminado_en: null,
        creado_por_id: 1,
      });
      expect(await historial(tx, 'red', id)).toEqual([
        expect.objectContaining({ accion: 'crear', usuario_id: 1 }),
      ]);
    });
  });

  it('can be created inactive and without the optional fields, which stay empty', async () => {
    await conServicio(async (service, tx) => {
      const f = await forti(tx);
      const { id } = await service.crear(DBA, red({ forti: { id: f.id }, activo: false }));
      expect(await tx.red.findUniqueOrThrow({ where: { id } })).toMatchObject({
        estado: 'inactivo',
        descripcion: null,
        segmento_cidr: null,
        notas: null,
      });
    });
  });

  it('the administrador can too', async () => {
    await conServicio(async (service, tx) => {
      const f = await forti(tx);
      const { id } = await service.crear(actor('administrador'), red({ forti: { id: f.id } }));
      expect(id).toBeGreaterThan(0);
    });
  });

  it('a red and a VLAN may have the same name: they are different kinds', async () => {
    await conServicio(async (service, tx) => {
      const f = await forti(tx);
      const { id: redId } = await service.crear(DBA, red({ forti: { id: f.id }, nombre: 'Misma' }));
      await expect(
        service.crear(DBA, vlan({ forti: { id: f.id }, redId, nombre: 'Misma' })),
      ).resolves.toHaveProperty('id');
    });
  });

  it('the name of one that was eliminated is free again', async () => {
    await conServicio(async (service, tx) => {
      const f = await forti(tx);
      const { id } = await service.crear(DBA, red({ forti: { id: f.id }, nombre: 'Reusable' }));
      await tx.red.update({
        where: { id },
        data: { eliminado_en: new Date(), eliminado_por_id: 1 },
      });
      await actAs(tx, 'rol_dba', 1);
      const otra = await service.crear(DBA, red({ forti: { id: f.id }, nombre: 'Reusable' }));
      expect(otra.id).not.toBe(id);
    });
  });
});

describe('the forti', () => {
  it('one that is typed and does not exist is added in the same save', async () => {
    await conServicio(async (service, tx) => {
      await actAs(tx, 'rol_administrador', 1);
      const antes = await tx.forti.count();
      const { id } = await service.crear(DBA, red({ forti: { nombre: 'Forti nuevo HU-07' } }));
      expect(await tx.forti.count()).toBe(antes + 1);
      const creado = await tx.forti.findFirstOrThrow({ where: { nombre: 'Forti nuevo HU-07' } });
      expect(creado.activo).toBe(true);
      expect((await tx.red.findUniqueOrThrow({ where: { id } })).forti_id).toBe(creado.id);

      const deLaRed = await historial(tx, 'red', id);
      const delForti = await historial(tx, 'forti', creado.id);
      expect(delForti).toEqual([expect.objectContaining({ accion: 'crear' })]);
      expect(delForti[0]!.cambio_id).toBe(deLaRed[0]!.cambio_id);
    });
  });

  it('a name that already exists, with other capitals, accents or spaces, uses that one: nothing is added', async () => {
    await conServicio(async (service, tx) => {
      const f = await forti(tx, 'Forti Núcleo HU-07');
      const antes = await tx.forti.count();
      const { id } = await service.crear(DBA, red({ forti: { nombre: ' forti  nucleo hu07 ' } }));
      expect(await tx.forti.count()).toBe(antes);
      expect((await tx.red.findUniqueOrThrow({ where: { id } })).forti_id).toBe(f.id);
    });
  });

  it('one that is inactive is not used, by id or by name', async () => {
    await conServicio(async (service, tx) => {
      const f = await forti(tx, 'Forti apagado HU-07', false);
      expect(await refused(service.crear(DBA, red({ forti: { id: f.id } })))).toEqual({
        status: 400,
        code: 'invalid_request',
        fields: { forti: 'Ese forti está desactivado.' },
      });
    });
    await conServicio(async (service, tx) => {
      await forti(tx, 'Forti apagado HU-07', false);
      const problema = await refused(
        service.crear(DBA, red({ forti: { nombre: 'forti apagado hu07' } })),
      );
      expect(problema.fields).toEqual({ forti: 'Ese forti está desactivado.' });
    });
  });

  it('an id that does not exist is refused', async () => {
    await conServicio(async (service) => {
      const problema = await refused(service.crear(DBA, red({ forti: { id: 2_000_000_000 } })));
      expect(problema.fields).toEqual({ forti: 'Elige un forti de la lista.' });
    });
  });
});

describe('a name that is taken', () => {
  it('a red: 409 under «nombre», even with other capitals, accents or spaces', async () => {
    await conServicio(async (service, tx) => {
      const f = await forti(tx);
      await service.crear(DBA, red({ forti: { id: f.id }, nombre: 'Red Núcleo-1' }));
      expect(
        await refused(service.crear(DBA, red({ forti: { id: f.id }, nombre: ' red  nucleo-1 ' }))),
      ).toEqual({
        status: 409,
        code: 'nombre_duplicado',
        fields: { nombre: 'Ya existe una red vigente con ese nombre.' },
      });
    });
  });

  it('a VLAN: 409 under «nombre»', async () => {
    await conServicio(async (service, tx) => {
      const f = await forti(tx);
      const { id: redId } = await service.crear(DBA, red({ forti: { id: f.id } }));
      await service.crear(DBA, vlan({ forti: { id: f.id }, redId, nombre: 'Servidores' }));
      expect(
        await refused(
          service.crear(DBA, vlan({ forti: { id: f.id }, redId, nombre: 'SERVIDORES' })),
        ),
      ).toEqual({
        status: 409,
        code: 'nombre_duplicado',
        fields: { nombre: 'Ya existe una VLAN vigente con ese nombre.' },
      });
    });
  });
});

describe('a VLAN', () => {
  it('belongs to a red and keeps its segment and gateway', async () => {
    await conServicio(async (service, tx) => {
      const f = await forti(tx);
      const { id: redId } = await service.crear(DBA, red({ forti: { id: f.id } }));
      const { id } = await service.crear(
        DBA,
        vlan({
          forti: { id: f.id },
          redId,
          segmentoCidr: '10.7.1.0/24',
          puertaEnlace: '10.7.1.1',
          descripcion: 'Servidores',
        }),
      );
      expect(await tx.vlan.findUniqueOrThrow({ where: { id } })).toMatchObject({
        nombre: 'VLAN HU-07',
        red_id: redId,
        forti_id: f.id,
        segmento_cidr: '10.7.1.0/24',
        puerta_enlace: '10.7.1.1',
        descripcion: 'Servidores',
        estado: 'activo',
      });
      expect(await historial(tx, 'vlan', id)).toEqual([
        expect.objectContaining({ accion: 'crear' }),
      ]);
    });
  });

  it('can have another forti than its red: the form warns, the API does not stop it', async () => {
    await conServicio(async (service, tx) => {
      const a = await forti(tx, 'Forti A HU-07');
      const b = await forti(tx, 'Forti B HU-07');
      const { id: redId } = await service.crear(DBA, red({ forti: { id: a.id } }));
      const { id } = await service.crear(DBA, vlan({ forti: { id: b.id }, redId }));
      expect((await tx.vlan.findUniqueOrThrow({ where: { id } })).forti_id).toBe(b.id);
    });
  });

  it('a red that does not exist, or that was eliminated, is refused', async () => {
    await conServicio(async (service, tx) => {
      const f = await forti(tx);
      const inexistente = await refused(
        service.crear(DBA, vlan({ forti: { id: f.id }, redId: 2_000_000_000 })),
      );
      expect(inexistente.fields).toEqual({ redId: 'Elige una red que exista.' });
      const { id: redId } = await service.crear(DBA, red({ forti: { id: f.id } }));
      await tx.red.update({
        where: { id: redId },
        data: { eliminado_en: new Date(), eliminado_por_id: 1 },
      });
      await actAs(tx, 'rol_dba', 1);
      const eliminada = await refused(service.crear(DBA, vlan({ forti: { id: f.id }, redId })));
      expect(eliminada.fields).toEqual({ redId: 'Elige una red que exista.' });
    });
  });
});

describe('who can create', () => {
  it('the programador is refused by the database itself: it has no write on the inventory', async () => {
    await conServicio(async (service, tx) => {
      const f = await forti(tx);
      const error = await service.crear(actor('programador'), red({ forti: { id: f.id } })).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect(error).toBeDefined();
      expect(databaseError(error).message).toMatch(/permission denied/i);
    });
  });
});
