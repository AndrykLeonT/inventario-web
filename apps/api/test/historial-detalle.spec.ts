// The history of a record of the inventory (HU-19) with real data and the real database roles. Every test builds its
// data as administrador inside a transaction that ends in ROLLBACK; the triggers write the history as they do in
// production, and HistorialService reads it over the same transaction. All the rows of a test share one instant
// (`now()` does not move inside a transaction), so the order is the one of `id`, which the service also uses.
import { NotFoundException } from '@nestjs/common';
import { afterAll, describe, expect, it } from 'vitest';
import { ENTIDADES_LISTADO, TAMANO_HISTORIAL } from '@inventario/shared';
import type { SessionUser } from '../src/auth/session.service.js';
import { HistorialService } from '../src/inventario/historial/historial.service.js';
import {
  actAs,
  closeDatabase,
  expectDatabaseRejection,
  inRollback,
  transactionOver,
  type Tx,
} from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;
const actor = (rol: SessionUser['rol']): SessionUser => ({ usuarioId: 1, rol }) as SessionUser;
const DBA = actor('trabajador');

const conServicio = <T>(fn: (service: HistorialService, tx: Tx) => Promise<T>) =>
  inRollback(ADMIN, async (tx) => fn(new HistorialService(transactionOver(tx)), tx));

const asAdmin = (tx: Tx) => actAs(tx, 'rol_administrador', 1);

/** Two VLANs of one red, an IP with its type, and a host: what the fields that point to other records need. */
async function datos(tx: Tx) {
  await asAdmin(tx);
  const forti = await tx.forti.create({ data: { nombre: 'Forti HU-19' } });
  const otroForti = await tx.forti.create({ data: { nombre: 'Otro forti HU-19' } });
  const tipo = await tx.tipo_asignacion_ip.create({ data: { nombre: 'Fija HU-19' } });
  const red = await tx.red.create({ data: { nombre: 'Red HU-19', forti_id: forti.id } });
  const vlanA = await tx.vlan.create({
    data: { nombre: 'VLAN A HU-19', red_id: red.id, forti_id: forti.id },
  });
  const vlanB = await tx.vlan.create({
    data: { nombre: 'VLAN B HU-19', red_id: red.id, forti_id: forti.id },
  });
  const ip = await tx.ip.create({
    data: { direccion: '10.19.0.5', vlan_id: vlanA.id, tipo_asignacion_id: tipo.id },
  });
  const host = await tx.host_fisico.create({ data: { nombre: 'Host HU-19' } });
  return { forti, otroForti, tipo, red, vlanA, vlanB, ip, host };
}

describe('the creation and the edits of a record', () => {
  it('a new record has one save, «crear», with who made it and no fields', async () => {
    await conServicio(async (service, tx) => {
      const { red } = await datos(tx);
      const respuesta = await service.get(DBA, 'red', red.id, 1);
      expect(respuesta).toMatchObject({ pagina: 1, total: 1, hayMas: false });
      expect(respuesta.cambios).toHaveLength(1);
      expect(respuesta.cambios[0]).toMatchObject({ accion: 'crear', nota: null, campos: [] });
      expect(respuesta.cambios[0]!.usuario).toBeTruthy();
      expect(new Date(respuesta.cambios[0]!.fecha).getTime()).not.toBeNaN();
    });
  });

  it('an edit is one save with its fields, before and after, and the newest goes first', async () => {
    await conServicio(async (service, tx) => {
      const { red } = await datos(tx);
      await tx.red.update({
        where: { id: red.id },
        data: { nombre: 'Red nueva HU-19', descripcion: 'Principal' },
      });
      await tx.red.update({ where: { id: red.id }, data: { segmento_cidr: '10.19.0.0/16' } });

      const { cambios, total } = await service.get(DBA, 'red', red.id, 1);
      expect(total).toBe(3);
      expect(cambios.map((c) => c.accion)).toEqual(['editar', 'editar', 'crear']);
      expect(cambios[0]!.campos).toEqual([
        { campo: 'segmento_cidr', anterior: null, nuevo: '10.19.0.0/16' },
      ]);
      const campos = [...cambios[1]!.campos].sort((a, b) => a.campo.localeCompare(b.campo));
      expect(campos).toEqual([
        { campo: 'descripcion', anterior: null, nuevo: 'Principal' },
        { campo: 'nombre', anterior: 'Red HU-19', nuevo: 'Red nueva HU-19' },
      ]);
    });
  });

  it('never lists the audit columns, and does not mix in other records', async () => {
    await conServicio(async (service, tx) => {
      const { red, vlanA } = await datos(tx);
      await tx.red.update({ where: { id: red.id }, data: { nombre: 'Otro nombre HU-19' } });
      await tx.vlan.update({ where: { id: vlanA.id }, data: { descripcion: 'No es de la red' } });

      const { cambios } = await service.get(DBA, 'red', red.id, 1);
      const campos = cambios.flatMap((c) => c.campos.map((f) => f.campo));
      expect(campos).toEqual(['nombre']);
      for (const prohibido of ['actualizado_en', 'actualizado_por_id', 'creado_en']) {
        expect(campos).not.toContain(prohibido);
      }
    });
  });

  it('says the active and inactive changes as «inactivar» and «activar»', async () => {
    await conServicio(async (service, tx) => {
      const { host } = await datos(tx);
      await tx.host_fisico.update({ where: { id: host.id }, data: { estado: 'inactivo' } });
      await tx.host_fisico.update({ where: { id: host.id }, data: { estado: 'activo' } });

      const { cambios } = await service.get(DBA, 'host_fisico', host.id, 1);
      expect(cambios.map((c) => c.accion)).toEqual(['activar', 'inactivar', 'crear']);
      expect(cambios[1]!.campos).toEqual([
        { campo: 'estado', anterior: 'activo', nuevo: 'inactivo' },
      ]);
    });
  });
});

describe('the fields that point to another record', () => {
  it('say the name, not the id: forti, VLAN, type of assignment and the IP of a host', async () => {
    await conServicio(async (service, tx) => {
      const { vlanA, vlanB, ip, host, forti, otroForti } = await datos(tx);

      await tx.ip.update({ where: { id: ip.id }, data: { vlan_id: vlanB.id } });
      expect((await service.get(DBA, 'ip', ip.id, 1)).cambios[0]!.campos).toEqual([
        { campo: 'vlan_id', anterior: vlanA.nombre, nuevo: vlanB.nombre },
      ]);

      await tx.host_fisico.update({ where: { id: host.id }, data: { ip_id: ip.id } });
      expect((await service.get(DBA, 'host_fisico', host.id, 1)).cambios[0]!.campos).toEqual([
        { campo: 'ip_id', anterior: null, nuevo: '10.19.0.5' },
      ]);

      await tx.vlan.update({ where: { id: vlanA.id }, data: { forti_id: otroForti.id } });
      expect((await service.get(DBA, 'vlan', vlanA.id, 1)).cambios[0]!.campos).toEqual([
        { campo: 'forti_id', anterior: forti.nombre, nuevo: otroForti.nombre },
      ]);
    });
  });

  it('an id that no longer points to anything is shown as «#id», not hidden', async () => {
    await conServicio(async (service, tx) => {
      const { red } = await datos(tx);
      const huerfano = (await tx.forti.create({ data: { nombre: 'Forti huérfano HU-19' } })).id;
      await tx.red.update({ where: { id: red.id }, data: { forti_id: huerfano } });
      // a value of the catalog that was never used can be removed for real (D-90); the history keeps the id
      await tx.red.update({
        where: { id: red.id },
        data: { forti_id: (await tx.forti.findFirstOrThrow()).id },
      });
      await tx.$executeRaw`DELETE FROM forti WHERE id = ${huerfano}`;

      const { cambios } = await service.get(DBA, 'red', red.id, 1);
      expect(cambios[1]!.campos).toEqual([
        expect.objectContaining({ campo: 'forti_id', nuevo: `#${huerfano}` }),
      ]);
    });
  });
});

describe('eliminating and restoring', () => {
  it('shows «eliminar» and «restaurar» with the reason, and an eliminated record still has its history', async () => {
    await conServicio(async (service, tx) => {
      const { ip } = await datos(tx);
      await tx.ip.update({
        where: { id: ip.id },
        data: { eliminado_en: new Date(), eliminado_por_id: 1 },
      });
      await tx.$queryRaw`SELECT set_config('app.nota', 'Se eliminó por error', true)`;
      await tx.ip.update({
        where: { id: ip.id },
        data: { eliminado_en: null, eliminado_por_id: null },
      });

      const { cambios } = await service.get(DBA, 'ip', ip.id, 1);
      expect(cambios.map((c) => c.accion)).toEqual(['restaurar', 'eliminar', 'crear']);
      expect(cambios[0]).toMatchObject({ nota: 'Se eliminó por error', campos: [] });
      expect(cambios[1]!.nota).toBeNull();
    });
  });
});

describe('the pages', () => {
  it(`gives ${TAMANO_HISTORIAL} saves a page, no one twice, and says if there are more`, async () => {
    await conServicio(async (service, tx) => {
      const { vlanA } = await datos(tx);
      for (let i = 1; i <= 30; i++) {
        await tx.vlan.update({
          where: { id: vlanA.id },
          data: { descripcion: `descripción ${i}` },
        });
      }

      const primera = await service.get(DBA, 'vlan', vlanA.id, 1);
      const segunda = await service.get(DBA, 'vlan', vlanA.id, 2);
      const tercera = await service.get(DBA, 'vlan', vlanA.id, 3);
      expect(primera).toMatchObject({ pagina: 1, total: 31, hayMas: true });
      expect(primera.cambios).toHaveLength(TAMANO_HISTORIAL);
      expect(segunda).toMatchObject({ pagina: 2, total: 31, hayMas: false });
      expect(segunda.cambios).toHaveLength(31 - TAMANO_HISTORIAL);
      expect(tercera).toMatchObject({ cambios: [], hayMas: false });

      const ids = [...primera.cambios, ...segunda.cambios].map((c) => c.cambioId);
      expect(new Set(ids).size).toBe(31);
      expect(primera.cambios[0]!.campos[0]).toMatchObject({ nuevo: 'descripción 30' });
      expect(segunda.cambios.at(-1)!.accion).toBe('crear');
    });
  });
});

describe('who can read it', () => {
  it('a record that does not exist is a 404, on every entity', async () => {
    await conServicio(async (service) => {
      for (const entidad of ENTIDADES_LISTADO) {
        await expect(service.get(DBA, entidad, 2_147_000_000, 1), entidad).rejects.toBeInstanceOf(
          NotFoundException,
        );
      }
    });
  });

  it('the programador is refused by the database itself, not only by the guard of the route', async () => {
    await inRollback(ADMIN, async (tx) => {
      await expectDatabaseRejection(
        (async () => {
          await actAs(tx, 'rol_programador', 1);
          return tx.$queryRaw`SELECT 1 FROM historial_cambios LIMIT 1`;
        })(),
        /permission denied/i,
      );
    });
  });

  it('nobody can rewrite the history, not even the administrador', async () => {
    await inRollback(ADMIN, async (tx) => {
      await asAdmin(tx);
      await expectDatabaseRejection(
        tx.$executeRaw`UPDATE historial_cambios SET valor_nuevo = 'x'`,
        /permission denied|solo para agregar/i,
      );
    });
  });
});
