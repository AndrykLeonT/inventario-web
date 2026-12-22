// Delete and restore a record of the inventory (HU-15, D-76, D-87, D-132) with the real database and its real roles,
// in the nine types: what is said before, what changes, what the history keeps and who cannot. Every test ends in
// ROLLBACK.
import { afterAll, describe, expect, it } from 'vitest';
import type { SessionUser } from '../src/auth/session.service.js';
import { AltaService } from '../src/inventario/alta/alta.service.js';
import type { AltaInput } from '../src/inventario/alta/alta.dto.js';
import { EliminacionLogicaService } from '../src/inventario/eliminacion-logica.service.js';
import { DEFINICIONES_ELIMINACION } from '../src/inventario/eliminacion/eliminacion.registry.js';
import { EliminacionService } from '../src/inventario/eliminacion/eliminacion.service.js';
import { apoyos, TIPOS } from './utils/alta-tipos.ts';
import { actAs, closeDatabase, inRollback, transactionOver, type Tx } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;
const actor = (rol: SessionUser['rol']): SessionUser => ({ usuarioId: 1, rol }) as SessionUser;
const DBA = actor('trabajador');

const conServicios = <T>(
  fn: (s: { alta: AltaService; eliminacion: EliminacionService }, tx: Tx) => Promise<T>,
) =>
  inRollback(ADMIN, async (tx) => {
    const database = transactionOver(tx);
    return fn(
      {
        alta: new AltaService(database),
        eliminacion: new EliminacionService(database, new EliminacionLogicaService(database)),
      },
      tx,
    );
  });

const acciones = (tx: Tx, tabla: string, id: number) =>
  tx.$queryRaw<{ accion: string; nota: string | null }[]>`
    SELECT accion::text AS accion, nota FROM historial_cambios
     WHERE tabla = ${tabla} AND registro_id = ${id} AND accion IN ('eliminar', 'restaurar')
     ORDER BY id`;

describe.each(TIPOS)('deleting and restoring: $nombre', (tipo) => {
  it('is deleted and restored with its reason, and the history keeps both', async () => {
    await conServicios(async ({ alta, eliminacion }, tx) => {
      const a = await apoyos(alta, tx);
      const { id } = await alta.crear(DBA, tipo.alta(a, { activo: true }));
      const { tabla } = DEFINICIONES_ELIMINACION[tipo.entidad];

      expect(await eliminacion.eliminar(DBA, tipo.entidad, id)).toEqual({ id });
      expect((await eliminacion.impacto(DBA, tipo.entidad, id)).eliminado).toBe(true);

      await eliminacion.restaurar(actor('administrador'), tipo.entidad, id, 'Se borró por error');
      expect((await eliminacion.impacto(DBA, tipo.entidad, id)).eliminado).toBe(false);

      await actAs(tx, 'rol_administrador', 1);
      const cambios = await acciones(tx, tabla, id);
      expect(cambios.map((c) => c.accion)).toEqual(['eliminar', 'restaurar']);
      expect(cambios[1]?.nota).toBe('Se borró por error');
    });
  });

  it('twice is refused, restoring a current one too, and one that does not exist is not found', async () => {
    await conServicios(async ({ alta, eliminacion }, tx) => {
      const a = await apoyos(alta, tx);
      const { id } = await alta.crear(DBA, tipo.alta(a, { activo: true }));
      await expect(eliminacion.restaurar(DBA, tipo.entidad, id, 'x')).rejects.toMatchObject({
        kind: 'registro_vigente',
      });
      await eliminacion.eliminar(DBA, tipo.entidad, id);
      await expect(eliminacion.eliminar(DBA, tipo.entidad, id)).rejects.toMatchObject({
        kind: 'registro_eliminado',
      });
      await expect(eliminacion.eliminar(DBA, tipo.entidad, 2_000_000_000)).rejects.toMatchObject({
        name: 'RegistroNotFoundError',
      });
      await expect(eliminacion.impacto(DBA, tipo.entidad, 2_000_000_000)).rejects.toMatchObject({
        name: 'RegistroNotFoundError',
      });
    });
  });

  it('the programador cannot', async () => {
    await conServicios(async ({ alta, eliminacion }, tx) => {
      const a = await apoyos(alta, tx);
      const { id } = await alta.crear(DBA, tipo.alta(a, { activo: true }));
      await expect(eliminacion.eliminar(actor('programador'), tipo.entidad, id)).rejects.toThrow();
    });
  });
});

/** A proyecto with a virtual server (on a host, with an address) that hosts a database consulted by an aplicación. */
async function inventarioRelacionado(alta: AltaService, tx: Tx) {
  const a = await apoyos(alta, tx);
  const crear = async (entidad: string, datos: object) =>
    (await alta.crear(DBA, { entidad, datos: { activo: true, ...datos } } as AltaInput)).id;
  await actAs(tx, 'rol_administrador', 1);
  const tipoVm =
    (await tx.tipo_asignacion_ip.findFirst({ where: { nombre: 'Servidor virtual' } })) ??
    (await tx.tipo_asignacion_ip.create({ data: { nombre: 'Servidor virtual' } }));
  const ipId = await crear('ip', {
    direccion: '10.15.0.1',
    vlanId: a.vlanId,
    tipoAsignacion: { id: tipoVm.id },
  });
  const vmId = await crear('servidor_virtual', {
    nombre: 'vm-hu15',
    hostFisicoId: a.hostId,
    ipId,
    migrarNube: false,
    convertirContenedor: false,
  });
  const bdId = await crear('base_datos', {
    nombre: 'BD HU-15',
    proyectoId: a.proyectoId,
    servidorVirtualId: vmId,
    respaldos: [],
  });
  const appId = await crear('aplicacion', {
    nombre: 'App HU-15',
    proyectoId: a.proyectoId,
    consulta: [bdId],
  });
  return { ...a, ipId, vmId, bdId, appId };
}

describe('what is in the way (HU-15)', () => {
  it('lists the current records that depend on it', async () => {
    await conServicios(async ({ alta, eliminacion }, tx) => {
      const r = await inventarioRelacionado(alta, tx);
      const de = async (entidad: Parameters<EliminacionService['impacto']>[1], id: number) =>
        (await eliminacion.impacto(DBA, entidad, id)).dependientes.map(
          (d) => `${d.entidad}:${d.id}`,
        );
      expect(await de('red', r.redId)).toEqual([`vlan:${r.vlanId}`]);
      expect(await de('vlan', r.vlanId)).toEqual([`ip:${r.ipId}`]);
      expect(await de('ip', r.ipId)).toEqual([`servidor_virtual:${r.vmId}`]);
      expect(await de('host_fisico', r.hostId)).toEqual([`servidor_virtual:${r.vmId}`]);
      expect(await de('servidor_virtual', r.vmId)).toEqual([`base_datos:${r.bdId}`]);
      expect(await de('proyecto', r.proyectoId)).toEqual([
        `aplicacion:${r.appId}`,
        `base_datos:${r.bdId}`,
      ]);
    });
  });

  it('the database refuses to delete with dependents', async () => {
    await conServicios(async ({ alta, eliminacion }, tx) => {
      const r = await inventarioRelacionado(alta, tx);
      await expect(eliminacion.eliminar(DBA, 'servidor_virtual', r.vmId)).rejects.toMatchObject({
        kind: 'dependientes_vigentes',
      });
    });
  });

  it('a service that others use says which, and can be deleted', async () => {
    await conServicios(async ({ alta, eliminacion }, tx) => {
      const r = await inventarioRelacionado(alta, tx);
      const impacto = await eliminacion.impacto(DBA, 'base_datos', r.bdId);
      expect(impacto.dependientes).toEqual([]);
      expect(impacto.usadoPor.map((u) => u.id)).toEqual([r.appId]);
      await eliminacion.eliminar(DBA, 'base_datos', r.bdId);
    });
  });

  it('a virtual server says which address it frees, and does not get it back', async () => {
    await conServicios(async ({ alta, eliminacion }, tx) => {
      const r = await inventarioRelacionado(alta, tx);
      await eliminacion.eliminar(DBA, 'base_datos', r.bdId);
      expect((await eliminacion.impacto(DBA, 'servidor_virtual', r.vmId)).ip).toBe('10.15.0.1');
      await eliminacion.eliminar(DBA, 'servidor_virtual', r.vmId);
      await eliminacion.restaurar(DBA, 'servidor_virtual', r.vmId, 'Vuelve');
      expect((await eliminacion.impacto(DBA, 'servidor_virtual', r.vmId)).ip).toBeNull();
    });
  });

  it('names the deleted parents that have to be restored first, and the database refuses', async () => {
    await conServicios(async ({ alta, eliminacion }, tx) => {
      const r = await inventarioRelacionado(alta, tx);
      await eliminacion.eliminar(DBA, 'base_datos', r.bdId);
      await eliminacion.eliminar(DBA, 'aplicacion', r.appId);
      await eliminacion.eliminar(DBA, 'servidor_virtual', r.vmId);
      await eliminacion.eliminar(DBA, 'proyecto', r.proyectoId);
      const impacto = await eliminacion.impacto(DBA, 'base_datos', r.bdId);
      expect(impacto.padresEliminados.map((p) => p.entidad)).toEqual([
        'proyecto',
        'servidor_virtual',
      ]);
      await expect(eliminacion.restaurar(DBA, 'base_datos', r.bdId, 'x')).rejects.toMatchObject({
        kind: 'padre_eliminado',
      });
    });
  });

  it('an address that was used again cannot be restored', async () => {
    await conServicios(async ({ alta, eliminacion }, tx) => {
      const a = await apoyos(alta, tx);
      const ip = {
        entidad: 'ip',
        datos: {
          direccion: '10.15.0.2',
          vlanId: a.vlanId,
          tipoAsignacion: { id: a.tipo.id },
          activo: true,
        },
      } as AltaInput;
      const { id } = await alta.crear(DBA, ip);
      await eliminacion.eliminar(DBA, 'ip', id);
      await alta.crear(DBA, ip);
      await expect(eliminacion.restaurar(DBA, 'ip', id, 'x')).rejects.toMatchObject({
        kind: 'valor_unico_vigente',
      });
    });
  });

  it('an API is not deleted as an aplicación', async () => {
    await conServicios(async ({ alta, eliminacion }, tx) => {
      const a = await apoyos(alta, tx);
      const { id } = await alta.crear(DBA, {
        entidad: 'api',
        datos: { nombre: 'API HU-15', proyectoId: a.proyectoId, activo: true },
      } as AltaInput);
      await expect(eliminacion.eliminar(DBA, 'aplicacion', id)).rejects.toMatchObject({
        name: 'RegistroNotFoundError',
      });
    });
  });
});
