// Mantener catálogos (HT-11, D-71, D-89, D-90) with real data and the real database roles. Every test builds its
// data as administrador inside a transaction that ends in ROLLBACK, and calls CatalogosService over it with the role
// of each person. A statement that the database rejects aborts the transaction, so the test that provokes one ends
// with it.
import { afterAll, describe, expect, it } from 'vitest';
import { UnprocessableEntityException } from '@nestjs/common';
import { CATALOGO_GRUPOS, CATALOGOS, type Catalogo } from '@inventario/shared';
import type { SessionUser } from '../src/auth/session.service.js';
import { CatalogosService } from '../src/catalogos/catalogos.service.js';
import { FieldsException } from '../src/errors/fields.exception.js';
import { RegistroConflictError, RegistroNotFoundError } from '../src/prisma/database-error.js';
import { actAs, closeDatabase, inRollback, transactionOver, type Tx } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;

const actor = (rol: SessionUser['rol']): SessionUser => ({ usuarioId: 1, rol }) as SessionUser;
const DBA = actor('trabajador');
const ADMINISTRADOR = actor('administrador');

/** Runs `fn` with a service over the transaction of the test, which ends in rollback. */
const conServicio = <T>(fn: (service: CatalogosService, tx: Tx) => Promise<T>) =>
  inRollback(ADMIN, async (tx) => fn(new CatalogosService(transactionOver(tx)), tx));

/** Prepares data as administrador (the service changes the role of the transaction on every call). */
const asAdmin = (tx: Tx) => actAs(tx, 'rol_administrador', 1);

const history = (tx: Tx, tabla: string, id: number) =>
  tx.historial_cambios.findMany({
    where: { tabla, registro_id: id },
    orderBy: { id: 'asc' },
    select: {
      accion: true,
      campo: true,
      valor_anterior: true,
      valor_nuevo: true,
      usuario_id: true,
    },
  });

/** A servicio that uses a criticidad, a project that uses a dependencia... the things that make a value "in use". */
async function usedBy(tx: Tx) {
  await asAdmin(tx);
  const dependencia = await tx.dependencia.create({ data: { nombre: 'Dependencia HT-11' } });
  const area = await tx.area.create({
    data: { dependencia_id: dependencia.id, nombre: 'Área HT-11' },
  });
  const criticidad = await tx.criticidad.create({ data: { nombre: 'Crítica HT-11' } });
  const proyecto = await tx.proyecto.create({
    data: { nombre: 'Proyecto HT-11', dependencia_id: dependencia.id, area_id: area.id },
  });
  await tx.servicio.create({
    data: {
      tipo: 'aplicacion',
      nombre: 'App HT-11',
      proyecto_id: proyecto.id,
      criticidad_id: criticidad.id,
    },
  });
  const forti = await tx.forti.create({ data: { nombre: 'Forti HT-11' } });
  await tx.red.create({ data: { nombre: 'Red HT-11', forti_id: forti.id } });
  return { dependencia, area, criticidad, forti, proyecto };
}

describe('resumen', () => {
  it('lists the 13 catalogs by group, as the side selector shows them, with how many values each has', async () => {
    await conServicio(async (service, tx) => {
      await asAdmin(tx);
      await tx.criticidad.create({ data: { nombre: 'Valor extra HT-11' } });
      const expected = await tx.criticidad.count();
      const resumen = await service.resumen(DBA);
      expect(resumen.map((r) => r.catalogo)).toEqual(CATALOGO_GRUPOS.flatMap((g) => g.catalogos));
      expect(resumen).toHaveLength(CATALOGOS.length);
      expect(resumen.find((r) => r.catalogo === 'criticidad')).toEqual({
        catalogo: 'criticidad',
        etiqueta: 'Criticidad',
        grupo: 'Servicios y aplicaciones',
        total: expected,
      });
      expect(resumen.find((r) => r.catalogo === 'area')?.grupo).toBe('Organización');
    });
  });
});

describe('create', () => {
  it.each(CATALOGOS.filter((c) => c !== 'area'))(
    'adds a value to %s, signed by who adds it, and it can be deleted while nobody uses it',
    async (catalogo) => {
      await conServicio(async (service, tx) => {
        const created = await service.create(DBA, catalogo, { nombre: 'Valor HT-11' });
        expect(created).toMatchObject({
          nombre: 'Valor HT-11',
          activo: true,
          enUso: 0,
          eliminable: true,
        });
        expect(await history(tx, catalogo, created.id)).toMatchObject([
          { accion: 'crear', usuario_id: 1 },
        ]);
        expect(await service.list(DBA, catalogo, { buscar: 'valor ht11' })).toEqual([created]);
        await service.remove(DBA, catalogo, created.id);
        expect(await service.list(DBA, catalogo, { buscar: 'valor ht11' })).toEqual([]);
      });
    },
  );

  it('adds an area to its dependencia and the list says which', async () => {
    await conServicio(async (service, tx) => {
      await asAdmin(tx);
      const dependencia = await tx.dependencia.create({ data: { nombre: 'Educación HT-11' } });
      const area = await service.create(DBA, 'area', {
        nombre: 'Sistemas',
        dependenciaId: dependencia.id,
      });
      expect(area).toMatchObject({
        nombre: 'Sistemas',
        dependenciaId: dependencia.id,
        dependenciaNombre: 'Educación HT-11',
        enUso: 0,
      });
      const deLaDependencia = await service.list(DBA, 'area', { dependenciaId: dependencia.id });
      expect(deLaDependencia).toEqual([area]);
      // the same name in another dependencia is another area
      const otra = await tx.dependencia.create({ data: { nombre: 'Salud HT-11' } });
      await service.create(DBA, 'area', { nombre: 'Sistemas', dependenciaId: otra.id });
      expect(await service.list(DBA, 'area', { buscar: 'sistemas' })).toHaveLength(2);
    });
  });

  it('does not add an area to a dependencia that does not exist or is deactivated', async () => {
    await conServicio(async (service, tx) => {
      await asAdmin(tx);
      const inactiva = await tx.dependencia.create({
        data: { nombre: 'Inactiva HT-11', activo: false },
      });
      await expect(
        service.create(DBA, 'area', { nombre: 'Área', dependenciaId: 2_000_000_000 }),
      ).rejects.toMatchObject({ fields: { dependenciaId: expect.stringContaining('no existe') } });
      const error = await service
        .create(DBA, 'area', { nombre: 'Área', dependenciaId: inactiva.id })
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(FieldsException);
      expect((error as FieldsException).fields.dependenciaId).toMatch(/desactivada/);
    });
  });

  it('refuses a name that is the same once case, accents and spaces are ignored (the programador never reaches this)', async () => {
    await conServicio(async (service) => {
      await service.create(DBA, 'criticidad', { nombre: 'Muy Crítica HT-11' });
      const error = await service
        .create(ADMINISTRADOR, 'criticidad', { nombre: ' muy  critica ht-11' })
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(RegistroConflictError);
      expect(error).toMatchObject({
        kind: 'nombre_duplicado',
        message: 'Ya existe un valor con ese nombre.',
      });
    });
  });

  it('refuses a repeated area name inside the dependencia, with its own message', async () => {
    await conServicio(async (service, tx) => {
      await asAdmin(tx);
      const dependencia = await tx.dependencia.create({ data: { nombre: 'Educación HT-11' } });
      await service.create(DBA, 'area', { nombre: 'Sistemas', dependenciaId: dependencia.id });
      await expect(
        service.create(DBA, 'area', { nombre: 'SISTEMAS', dependenciaId: dependencia.id }),
      ).rejects.toMatchObject({
        kind: 'nombre_duplicado',
        message: 'Ya existe un área con ese nombre en esa dependencia.',
      });
    });
  });
});

describe('rename', () => {
  it('changes the name, leaves it in the history and the records that use it show the new one', async () => {
    await conServicio(async (service, tx) => {
      const { dependencia, proyecto } = await usedBy(tx);
      const renamed = await service.rename(
        DBA,
        'dependencia',
        dependencia.id,
        'Educación y Cultura',
      );
      expect(renamed).toMatchObject({ id: dependencia.id, nombre: 'Educación y Cultura' });
      const changes = await history(tx, 'dependencia', dependencia.id);
      expect(changes.at(-1)).toMatchObject({
        accion: 'editar',
        campo: 'nombre',
        valor_anterior: 'Dependencia HT-11',
        valor_nuevo: 'Educación y Cultura',
        usuario_id: 1,
      });
      await asAdmin(tx);
      const read = await tx.proyecto.findUniqueOrThrow({
        where: { id: proyecto.id },
        select: { dependencia: { select: { nombre: true } } },
      });
      expect(read.dependencia.nombre).toBe('Educación y Cultura');
    });
  });

  it('lets a value change only its case or accents (it is not a duplicate of itself)', async () => {
    await conServicio(async (service) => {
      const created = await service.create(DBA, 'criticidad', { nombre: 'media ht-11' });
      const renamed = await service.rename(DBA, 'criticidad', created.id, 'Media HT-11');
      expect(renamed.nombre).toBe('Media HT-11');
    });
  });

  it('does not move an area to another dependencia: only the name changes', async () => {
    await conServicio(async (service, tx) => {
      const { area, dependencia } = await usedBy(tx);
      const renamed = await service.rename(DBA, 'area', area.id, 'Sistemas y Redes');
      expect(renamed).toMatchObject({ nombre: 'Sistemas y Redes', dependenciaId: dependencia.id });
    });
  });

  it('says that the value does not exist', async () => {
    await conServicio(async (service) => {
      await expect(service.rename(DBA, 'criticidad', 2_000_000_000, 'Nada')).rejects.toBeInstanceOf(
        RegistroNotFoundError,
      );
    });
  });

  it('refuses a name another value already has', async () => {
    await conServicio(async (service) => {
      await service.create(DBA, 'criticidad', { nombre: 'Alta HT-11' });
      const baja = await service.create(DBA, 'criticidad', { nombre: 'Baja HT-11' });
      await expect(service.rename(DBA, 'criticidad', baja.id, 'alta ht11')).rejects.toMatchObject({
        kind: 'nombre_duplicado',
      });
    });
  });
});

describe('setEstado', () => {
  it('deactivates and activates, and a value that is deactivated is no longer suggested but is still listed', async () => {
    await conServicio(async (service) => {
      const created = await service.create(DBA, 'estilo_api', { nombre: 'Estilo HT-11' });
      const off = await service.setEstado(DBA, 'estilo_api', created.id, false);
      expect(off).toMatchObject({ activo: false, nombre: 'Estilo HT-11' });
      expect(await service.list(DBA, 'estilo_api', { estado: 'activo', buscar: 'ht11' })).toEqual(
        [],
      );
      expect(await service.list(DBA, 'estilo_api', { estado: 'inactivo', buscar: 'ht11' })).toEqual(
        [off],
      );
      expect((await service.setEstado(DBA, 'estilo_api', created.id, true)).activo).toBe(true);
    });
  });

  it('deactivating a dependencia deactivates its areas; activating it does not bring them back', async () => {
    await conServicio(async (service, tx) => {
      const { dependencia, area } = await usedBy(tx);
      const off = await service.setEstado(DBA, 'dependencia', dependencia.id, false);
      expect(off).toMatchObject({ activo: false, areas: 1 });
      expect(await service.list(DBA, 'area', { dependenciaId: dependencia.id })).toMatchObject([
        { id: area.id, activo: false },
      ]);
      await service.setEstado(DBA, 'dependencia', dependencia.id, true);
      expect(await service.list(DBA, 'area', { dependenciaId: dependencia.id })).toMatchObject([
        { id: area.id, activo: false },
      ]);
      // now the area can be activated
      expect((await service.setEstado(DBA, 'area', area.id, true)).activo).toBe(true);
    });
  });

  it('tells how many areas of a dependencia are active, which are the ones a deactivation turns off', async () => {
    await conServicio(async (service, tx) => {
      const { dependencia, area } = await usedBy(tx);
      await asAdmin(tx);
      await tx.area.create({
        data: { dependencia_id: dependencia.id, nombre: 'Área apagada HT-48', activo: false },
      });
      const read = async () =>
        (await service.list(DBA, 'dependencia', {})).find((v) => v.id === dependencia.id);
      expect(await read()).toMatchObject({ areas: 2, areasActivas: 1 });
      await service.setEstado(DBA, 'area', area.id, false);
      expect(await read()).toMatchObject({ areas: 2, areasActivas: 0 });
      // only the dependencias carry the numbers of areas
      const [first] = await service.list(DBA, 'criticidad', {});
      expect(first).not.toHaveProperty('areasActivas');
    });
  });

  it('does not activate an area while its dependencia is deactivated', async () => {
    await conServicio(async (service, tx) => {
      const { dependencia, area } = await usedBy(tx);
      await service.setEstado(DBA, 'dependencia', dependencia.id, false);
      await expect(service.setEstado(DBA, 'area', area.id, true)).rejects.toBeInstanceOf(
        UnprocessableEntityException,
      );
    });
  });

  it('says that the value does not exist', async () => {
    await conServicio(async (service) => {
      await expect(service.setEstado(DBA, 'forti', 2_000_000_000, false)).rejects.toBeInstanceOf(
        RegistroNotFoundError,
      );
      await expect(service.setEstado(DBA, 'area', 2_000_000_000, true)).rejects.toBeInstanceOf(
        RegistroNotFoundError,
      );
    });
  });
});

describe('enUso and remove', () => {
  it('counts the records that use each value, deleted ones included, and a dependencia counts its areas', async () => {
    await conServicio(async (service, tx) => {
      const { dependencia, area, criticidad, forti } = await usedBy(tx);
      const byId = async (catalogo: Catalogo, id: number) =>
        (await service.list(DBA, catalogo, {})).find((v) => v.id === id);

      expect(await byId('criticidad', criticidad.id)).toMatchObject({
        enUso: 1,
        eliminable: false,
      });
      expect(await byId('forti', forti.id)).toMatchObject({ enUso: 1, eliminable: false });
      expect(await byId('area', area.id)).toMatchObject({ enUso: 1, eliminable: false });
      // the area, the project: 2
      expect(await byId('dependencia', dependencia.id)).toMatchObject({
        enUso: 2,
        areas: 1,
        eliminable: false,
      });

      // a project that is deleted logically still points at the dependencia: it still counts
      await asAdmin(tx);
      const alone = await tx.proyecto.create({
        data: { nombre: 'Proyecto sin servicios HT-11', dependencia_id: dependencia.id },
        select: { id: true },
      });
      expect(await byId('dependencia', dependencia.id)).toMatchObject({ enUso: 3 });
      await tx.proyecto.update({
        where: { id: alone.id },
        data: { eliminado_en: new Date(), eliminado_por_id: 1 },
        select: { id: true },
      });
      expect(await byId('dependencia', dependencia.id)).toMatchObject({ enUso: 3 });
    });
  });

  it('deletes a value nobody uses and leaves the previous value in the history', async () => {
    await conServicio(async (service, tx) => {
      const created = await service.create(ADMINISTRADOR, 'version_docker', {
        nombre: '99.9 HT-11',
      });
      await service.remove(ADMINISTRADOR, 'version_docker', created.id);
      await asAdmin(tx);
      const changes = await history(tx, 'version_docker', created.id);
      expect(changes.map((c) => c.accion)).toEqual(['crear', 'eliminar']);
      expect(JSON.parse(changes[1]!.valor_anterior!)).toMatchObject({
        id: created.id,
        nombre: '99.9 HT-11',
      });
    });
  });

  it('says that the value does not exist', async () => {
    await conServicio(async (service) => {
      await expect(service.remove(DBA, 'criticidad', 2_000_000_000)).rejects.toBeInstanceOf(
        RegistroNotFoundError,
      );
    });
  });

  it('refuses to delete a value that is in use and tells how many records use it', async () => {
    await conServicio(async (service, tx) => {
      const { criticidad } = await usedBy(tx);
      const error = await service.remove(DBA, 'criticidad', criticidad.id).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(RegistroConflictError);
      expect(error).toMatchObject({
        kind: 'en_uso',
        message: expect.stringMatching(/No se puede eliminar: lo usa 1 registro\. Desactívalo/),
      });
    });
  });

  it('refuses to delete a dependencia that has areas, and says so', async () => {
    await conServicio(async (service, tx) => {
      const { dependencia } = await usedBy(tx);
      await expect(service.remove(DBA, 'dependencia', dependencia.id)).rejects.toMatchObject({
        kind: 'en_uso',
        message: expect.stringMatching(/la dependencia tiene 1 área\./),
      });
    });
  });

  it('a dependencia can be deleted once it has no areas and no records', async () => {
    await conServicio(async (service) => {
      const dependencia = await service.create(DBA, 'dependencia', { nombre: 'Efímera HT-11' });
      const area = await service.create(DBA, 'area', {
        nombre: 'Efímera',
        dependenciaId: dependencia.id,
      });
      await expect(service.remove(DBA, 'dependencia', dependencia.id)).rejects.toMatchObject({
        kind: 'en_uso',
      });
      await service.remove(DBA, 'area', area.id);
      await service.remove(DBA, 'dependencia', dependencia.id);
      expect(await service.list(DBA, 'dependencia', { buscar: 'efimera ht11' })).toEqual([]);
    });
  });
});

describe('list', () => {
  it('searches ignoring case, accents and spaces, and orders by the normalized name', async () => {
    await conServicio(async (service) => {
      await service.create(DBA, 'despliegue', { nombre: 'Árbol HT-11' });
      await service.create(DBA, 'despliegue', { nombre: 'arroz HT-11' });
      await service.create(DBA, 'despliegue', { nombre: 'Zeta HT-11' });
      for (const text of ['ARBOL', 'árbol ht', 'arbolht11']) {
        expect(
          (await service.list(DBA, 'despliegue', { buscar: text })).map((v) => v.nombre),
        ).toEqual(['Árbol HT-11']);
      }
      const names = (await service.list(DBA, 'despliegue', { buscar: 'ht-11' })).map(
        (v) => v.nombre,
      );
      expect(names).toEqual(['Árbol HT-11', 'arroz HT-11', 'Zeta HT-11']);
    });
  });

  it('takes % _ and quotes as plain characters, not as wildcards', async () => {
    await conServicio(async (service) => {
      for (const text of ['%', "'; DROP TABLE criticidad; --", '\\']) {
        expect(await service.list(DBA, 'criticidad', { buscar: text }), text).toEqual([]);
      }
    });
  });
});
