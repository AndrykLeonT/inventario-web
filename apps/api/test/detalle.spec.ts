// The detail of a record of the inventory (HU-17, D-118) with real data and the real database roles. Every test builds
// its data as administrador inside a transaction that ends in ROLLBACK and asks DetalleService over it. A statement
// that the database rejects aborts the transaction, so the test that provokes one ends with it.
import { NotFoundException } from '@nestjs/common';
import { afterAll, describe, expect, it } from 'vitest';
import { ENTIDADES_LISTADO, TOPE_RELACION, type DetalleRespuesta } from '@inventario/shared';
import type { SessionUser } from '../src/auth/session.service.js';
import { DetalleService } from '../src/inventario/detalle/detalle.service.js';
import { actAs, closeDatabase, inRollback, transactionOver, type Tx } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;
const actor = (rol: SessionUser['rol']): SessionUser => ({ usuarioId: 1, rol }) as SessionUser;
const DBA = actor('trabajador');

const conServicio = <T>(fn: (service: DetalleService, tx: Tx) => Promise<T>) =>
  inRollback(ADMIN, async (tx) => fn(new DetalleService(transactionOver(tx)), tx));

const asAdmin = (tx: Tx) => actAs(tx, 'rol_administrador', 1);
const names = (answer: DetalleRespuesta, key: string) =>
  answer.relaciones[key]!.registros.map((r) => r.nombre);

/** A red with a VLAN, five IPs (two with a VM, one with a host, two free), a host and two VMs. */
async function infraestructura(tx: Tx) {
  await asAdmin(tx);
  const forti = await tx.forti.create({ data: { nombre: 'Forti HU-17' } });
  const asignacion = await tx.tipo_asignacion_ip.create({ data: { nombre: 'Fija HU-17' } });
  const so = await tx.sistema_operativo.create({ data: { nombre: 'Ubuntu HU-17' } });
  const red = await tx.red.create({
    data: {
      nombre: 'Red HU-17',
      forti_id: forti.id,
      descripcion: 'Red principal',
      segmento_cidr: '10.88.0.0/16',
      notas: 'Revisar con redes',
    },
  });
  const otraRed = await tx.red.create({ data: { nombre: 'Red vacía HU-17', forti_id: forti.id } });
  const vlan = await tx.vlan.create({
    data: {
      nombre: 'VLAN HU-17',
      red_id: red.id,
      forti_id: forti.id,
      segmento_cidr: '10.88.1.0/24',
      puerta_enlace: '10.88.1.1',
      fecha_vencimiento: new Date('2099-01-31T12:00:00Z'),
    },
  });
  const ip = (direccion: string, extra: object = {}) =>
    tx.ip.create({
      data: { direccion, vlan_id: vlan.id, tipo_asignacion_id: asignacion.id, ...extra },
    });
  const ip9 = await ip('10.88.1.9');
  const ip10 = await ip('10.88.1.10', { nombre: 'Base de datos' });
  const ip50 = await ip('10.88.1.50');
  const ip100 = await ip('10.88.1.100');
  const ipLibre = await ip('10.88.1.200');
  const host = await tx.host_fisico.create({
    data: { nombre: 'Host HU-17', ip_id: ip50.id, ubicacion: 'Rack 4', descripcion: 'Dell' },
  });
  const vm1 = await tx.servidor_virtual.create({
    data: {
      nombre: 'vm-b-hu17',
      host_fisico_id: host.id,
      ip_id: ip9.id,
      sistema_operativo_id: so.id,
      cpu: 4,
      memoria_gb: 8.5,
      num_discos: 2,
      espacio_disco_gb: 120,
    },
  });
  const vm2 = await tx.servidor_virtual.create({
    data: { nombre: 'vm-a-hu17', host_fisico_id: host.id, ip_id: ip10.id },
  });
  return { forti, red, otraRed, vlan, ip9, ip10, ip50, ip100, ipLibre, host, vm1, vm2 };
}

describe('red', () => {
  it('has its data, its forti by name and its VLANs, sorted by name', async () => {
    await conServicio(async (service, tx) => {
      const { red, vlan } = await infraestructura(tx);
      await tx.vlan.create({
        data: {
          nombre: 'Aaa HU-17',
          red_id: red.id,
          forti_id: (await tx.forti.findFirstOrThrow()).id,
        },
      });
      const detalle = await service.get(DBA, 'red', red.id);
      expect(detalle).toMatchObject({
        entidad: 'red',
        id: red.id,
        titulo: 'Red HU-17',
        estado: 'activo',
        eliminado: false,
        notas: 'Revisar con redes',
        datos: {
          nombre: 'Red HU-17',
          forti: 'Forti HU-17',
          descripcion: 'Red principal',
          segmento_cidr: '10.88.0.0/16',
        },
      });
      expect(names(detalle, 'vlans')).toEqual(['Aaa HU-17', 'VLAN HU-17']);
      expect(detalle.relaciones['vlans']!.registros.map((r) => r.entidad)).toEqual([
        'vlan',
        'vlan',
      ]);
      expect(detalle.relaciones['vlans']!.registros[1]).toMatchObject({
        id: vlan.id,
        eliminado: false,
      });
    });
  });

  it('a red with nothing under it says so, with a total of 0', async () => {
    await conServicio(async (service, tx) => {
      const { otraRed } = await infraestructura(tx);
      const detalle = await service.get(DBA, 'red', otraRed.id);
      expect(detalle.relaciones['vlans']).toEqual({ total: 0, registros: [] });
      expect(detalle.notas).toBeNull();
      expect(detalle.datos['descripcion']).toBeNull();
    });
  });

  it('does not list the VLANs that are eliminated', async () => {
    await conServicio(async (service, tx) => {
      const { red, forti } = await infraestructura(tx);
      const vacia = await tx.vlan.create({
        data: { nombre: 'Borrada HU-17', red_id: red.id, forti_id: forti.id },
      });
      await tx.vlan.update({ where: { id: vacia.id }, data: { eliminado_en: new Date() } });
      const detalle = await service.get(DBA, 'red', red.id);
      expect(names(detalle, 'vlans')).toEqual(['VLAN HU-17']);
      expect(detalle.relaciones['vlans']!.total).toBe(1);
    });
  });
});

describe('vlan', () => {
  it('has its red and forti, the date of expiry as a date, and its IPs sorted as addresses', async () => {
    await conServicio(async (service, tx) => {
      const { vlan, red } = await infraestructura(tx);
      const detalle = await service.get(DBA, 'vlan', vlan.id);
      expect(detalle.datos).toEqual({
        nombre: 'VLAN HU-17',
        red: 'Red HU-17',
        forti: 'Forti HU-17',
        descripcion: null,
        segmento_cidr: '10.88.1.0/24',
        puerta_enlace: '10.88.1.1',
        fecha_vencimiento: '2099-01-31',
      });
      expect(detalle.relaciones['red']).toEqual({
        total: 1,
        registros: [{ entidad: 'red', id: red.id, nombre: 'Red HU-17', eliminado: false }],
      });
      // 9, 10, 50, 100, 200: as numbers, not as text
      expect(names(detalle, 'ips')).toEqual([
        '10.88.1.9',
        '10.88.1.10',
        '10.88.1.50',
        '10.88.1.100',
        '10.88.1.200',
      ]);
    });
  });

  it('lists at most TOPE_RELACION records and says how many there are', async () => {
    await conServicio(async (service, tx) => {
      const { vlan, ipLibre } = await infraestructura(tx);
      // the 5 of the fixture and TOPE_RELACION more
      await tx.ip.createMany({
        data: Array.from({ length: TOPE_RELACION }, (_, i) => ({
          direccion: `10.88.2.${i + 1}`,
          vlan_id: vlan.id,
          tipo_asignacion_id: ipLibre.tipo_asignacion_id,
        })),
      });
      const detalle = await service.get(DBA, 'vlan', vlan.id);
      expect(detalle.relaciones['ips']!.total).toBe(TOPE_RELACION + 5);
      expect(detalle.relaciones['ips']!.registros).toHaveLength(TOPE_RELACION);
    });
  });
});

describe('ip', () => {
  it('assigned to a virtual server: its VLAN and the server that has it', async () => {
    await conServicio(async (service, tx) => {
      const { ip9, vlan, vm1 } = await infraestructura(tx);
      const detalle = await service.get(DBA, 'ip', ip9.id);
      expect(detalle.titulo).toBe('10.88.1.9');
      expect(detalle.datos).toEqual({
        direccion: '10.88.1.9',
        nombre: null,
        vlan: 'VLAN HU-17',
        tipo_asignacion: 'Fija HU-17',
        asignada_a: 'vm-b-hu17',
        fecha_vencimiento: null,
      });
      expect(detalle.relaciones['vlan']!.registros).toEqual([
        { entidad: 'vlan', id: vlan.id, nombre: 'VLAN HU-17', eliminado: false },
      ]);
      expect(detalle.relaciones['equipo']!.registros).toEqual([
        { entidad: 'servidor_virtual', id: vm1.id, nombre: 'vm-b-hu17', eliminado: false },
      ]);
    });
  });

  it('assigned to a physical host: the host is the equipment', async () => {
    await conServicio(async (service, tx) => {
      const { ip50, host } = await infraestructura(tx);
      const detalle = await service.get(DBA, 'ip', ip50.id);
      expect(detalle.datos['asignada_a']).toBe('Host HU-17');
      expect(detalle.relaciones['equipo']!.registros).toEqual([
        { entidad: 'host_fisico', id: host.id, nombre: 'Host HU-17', eliminado: false },
      ]);
    });
  });

  it('free: no equipment, and «asignada_a» is empty', async () => {
    await conServicio(async (service, tx) => {
      const { ipLibre } = await infraestructura(tx);
      const detalle = await service.get(DBA, 'ip', ipLibre.id);
      expect(detalle.datos['asignada_a']).toBeNull();
      expect(detalle.relaciones['equipo']).toEqual({ total: 0, registros: [] });
    });
  });

  it('when its server is eliminated the address is free again', async () => {
    await conServicio(async (service, tx) => {
      const { ip10, vm2 } = await infraestructura(tx);
      await tx.servidor_virtual.update({
        where: { id: vm2.id },
        data: { eliminado_en: new Date() },
      });
      const detalle = await service.get(DBA, 'ip', ip10.id);
      expect(detalle.datos['asignada_a']).toBeNull();
      expect(detalle.relaciones['equipo']!.total).toBe(0);
    });
  });
});

describe('host_fisico', () => {
  it('has its address and its virtual servers, sorted by name', async () => {
    await conServicio(async (service, tx) => {
      const { host, ip50, vm1, vm2 } = await infraestructura(tx);
      const detalle = await service.get(DBA, 'host_fisico', host.id);
      expect(detalle.datos).toEqual({
        nombre: 'Host HU-17',
        descripcion: 'Dell',
        ubicacion: 'Rack 4',
        ip: '10.88.1.50',
      });
      expect(detalle.relaciones['ip']!.registros).toEqual([
        { entidad: 'ip', id: ip50.id, nombre: '10.88.1.50', eliminado: false },
      ]);
      expect(detalle.relaciones['servidores_virtuales']!.registros.map((r) => r.id)).toEqual([
        vm2.id, // vm-a-hu17
        vm1.id, // vm-b-hu17
      ]);
    });
  });
});

describe('servidor_virtual', () => {
  it('has its data as numbers and yes/no, its host and its address', async () => {
    await conServicio(async (service, tx) => {
      const { vm1, host, ip9 } = await infraestructura(tx);
      const detalle = await service.get(DBA, 'servidor_virtual', vm1.id);
      expect(detalle.datos).toEqual({
        nombre: 'vm-b-hu17',
        cpu: 4,
        memoria_gb: 8.5,
        num_discos: 2,
        espacio_disco_gb: 120,
        sistema_operativo: 'Ubuntu HU-17',
        version_docker: null,
        version_compose: null,
        host_fisico: 'Host HU-17',
        ip: '10.88.1.9',
        migrar_nube: false,
        convertir_contenedor: false,
        fecha_vencimiento: null,
      });
      expect(detalle.relaciones['host_fisico']!.registros).toEqual([
        { entidad: 'host_fisico', id: host.id, nombre: 'Host HU-17', eliminado: false },
      ]);
      expect(detalle.relaciones['ip']!.registros).toEqual([
        { entidad: 'ip', id: ip9.id, nombre: '10.88.1.9', eliminado: false },
      ]);
    });
  });

  it('without an address it has no relation to it', async () => {
    await conServicio(async (service, tx) => {
      const { host } = await infraestructura(tx);
      const sinIp = await tx.servidor_virtual.create({
        data: { nombre: 'vm-sin-ip-hu17', host_fisico_id: host.id },
      });
      const detalle = await service.get(DBA, 'servidor_virtual', sinIp.id);
      expect(detalle.datos['ip']).toBeNull();
      expect(detalle.relaciones['ip']).toEqual({ total: 0, registros: [] });
    });
  });
});

describe('the envelope', () => {
  it('says who created and changed it, and when, as ISO instants', async () => {
    await conServicio(async (service, tx) => {
      const { red } = await infraestructura(tx);
      const admin = await tx.usuario.findUniqueOrThrow({
        where: { id: 1 },
        select: { nombre_completo: true },
      });
      const detalle = await service.get(DBA, 'red', red.id);
      expect(detalle.creadoPor).toBe(admin.nombre_completo);
      expect(detalle.actualizadoPor).toBe(admin.nombre_completo);
      expect(detalle.creadoEn).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
      expect(detalle.actualizadoEn).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(detalle.eliminadoEn).toBeNull();
      expect(detalle.eliminadoPor).toBeNull();
    });
  });

  it('the last update is the one that shows (and the history has the rest)', async () => {
    await conServicio(async (service, tx) => {
      const { red } = await infraestructura(tx);
      const antes = await service.get(DBA, 'red', red.id);
      await tx.red.update({ where: { id: red.id }, data: { descripcion: 'Cambiada' } });
      const despues = await service.get(DBA, 'red', red.id);
      expect(despues.datos['descripcion']).toBe('Cambiada');
      expect(Date.parse(despues.actualizadoEn)).toBeGreaterThanOrEqual(
        Date.parse(antes.actualizadoEn),
      );
      expect(despues.creadoEn).toBe(antes.creadoEn);
    });
  });

  it('is plain JSON for every entity: no dates, decimals or big numbers left to the serializer', async () => {
    await conServicio(async (service, tx) => {
      const { red, vlan, ip9, host, vm1 } = await infraestructura(tx);
      const dependencia = await tx.dependencia.create({ data: { nombre: 'Dependencia HU-17' } });
      const proyecto = await tx.proyecto.create({
        data: { nombre: 'Proyecto HU-17', dependencia_id: dependencia.id },
      });
      const aplicacion = await tx.servicio.create({
        data: { tipo: 'aplicacion', nombre: 'App HU-17', proyecto_id: proyecto.id },
      });
      await tx.aplicacion.create({ data: { servicio_id: aplicacion.id } });
      const api = await tx.servicio.create({
        data: { tipo: 'api', nombre: 'API HU-17', proyecto_id: proyecto.id },
      });
      await tx.api.create({ data: { servicio_id: api.id } });
      const baseDatos = await tx.servicio.create({
        data: { tipo: 'base_datos', nombre: 'BD HU-17', proyecto_id: proyecto.id },
      });
      await tx.base_datos.create({ data: { servicio_id: baseDatos.id } });
      await tx.respaldo_base_datos.create({
        data: { base_datos_id: baseDatos.id, nombre: 'Diario' },
      });
      const ids = {
        base_datos: baseDatos.id,
        aplicacion: aplicacion.id,
        api: api.id,
        red: red.id,
        vlan: vlan.id,
        ip: ip9.id,
        host_fisico: host.id,
        servidor_virtual: vm1.id,
        proyecto: proyecto.id,
      };
      for (const entidad of ENTIDADES_LISTADO) {
        const detalle = await service.get(DBA, entidad, ids[entidad]);
        expect(JSON.parse(JSON.stringify(detalle)), entidad).toEqual(detalle);
      }
    });
  });
});

describe('a record that is eliminated', () => {
  it('is still read, and says it is eliminated, by whom and when', async () => {
    await conServicio(async (service, tx) => {
      const { red, forti } = await infraestructura(tx);
      const vacia = await tx.red.create({ data: { nombre: 'Vacía HU-17', forti_id: forti.id } });
      await tx.red.update({ where: { id: vacia.id }, data: { eliminado_en: new Date() } });
      const detalle = await service.get(DBA, 'red', vacia.id);
      expect(detalle.eliminado).toBe(true);
      expect(detalle.eliminadoEn).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(detalle.eliminadoPor).not.toBeNull();
      expect((await service.get(DBA, 'red', red.id)).eliminado).toBe(false);
    });
  });

  it('keeps pointing to what it pointed to, even if that is eliminated too', async () => {
    await conServicio(async (service, tx) => {
      const { host } = await infraestructura(tx);
      const otroHost = await tx.host_fisico.create({ data: { nombre: 'Host viejo HU-17' } });
      const vm = await tx.servidor_virtual.create({
        data: { nombre: 'vm-vieja-hu17', host_fisico_id: otroHost.id },
      });
      // the VM goes first, then its host: the database does not let a host go with a VM that is still in use
      await tx.servidor_virtual.update({
        where: { id: vm.id },
        data: { eliminado_en: new Date() },
      });
      await tx.host_fisico.update({
        where: { id: otroHost.id },
        data: { eliminado_en: new Date() },
      });
      const detalle = await service.get(DBA, 'servidor_virtual', vm.id);
      expect(detalle.eliminado).toBe(true);
      expect(detalle.relaciones['host_fisico']!.registros).toEqual([
        { entidad: 'host_fisico', id: otroHost.id, nombre: 'Host viejo HU-17', eliminado: true },
      ]);
      expect(host.id).not.toBe(otroHost.id);
    });
  });
});

describe('what is not there or not allowed', () => {
  it.each(ENTIDADES_LISTADO)(
    '%s: an id that does not exist is a NotFoundException',
    async (entidad) => {
      await conServicio(async (service) => {
        await expect(service.get(DBA, entidad, 2_147_483_000)).rejects.toBeInstanceOf(
          NotFoundException,
        );
      });
    },
  );

  it('the programador is refused by the database itself, not only by the guard', async () => {
    await inRollback(ADMIN, async (tx) => {
      const { red } = await infraestructura(tx);
      const service = new DetalleService(transactionOver(tx));
      await expect(service.get(actor('programador'), 'red', red.id)).rejects.toThrow();
    });
  });
});
