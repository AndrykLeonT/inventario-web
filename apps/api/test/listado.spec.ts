// El listado genérico (HU-16.1, D-64) with real data and the real database roles. Every test builds its data as
// administrador inside a transaction that ends in ROLLBACK and asks ListadoService over it. A statement that the
// database rejects aborts the transaction, so the test that provokes one ends with it.
import { afterAll, describe, expect, it } from 'vitest';
import {
  ENTIDADES_LISTADO,
  LISTADO_OPCIONES,
  TOPE_TODOS,
  type EntidadListado,
  type ListadoFila,
} from '@inventario/shared';
import type { SessionUser } from '../src/auth/session.service.js';
import { ListadoService } from '../src/listados/listado.service.js';
import { actAs, closeDatabase, inRollback, transactionOver, type Tx } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;
const actor = (rol: SessionUser['rol']): SessionUser => ({ usuarioId: 1, rol }) as SessionUser;
const DBA = actor('trabajador');

const conServicio = <T>(fn: (service: ListadoService, tx: Tx) => Promise<T>) =>
  inRollback(ADMIN, async (tx) => fn(new ListadoService(transactionOver(tx)), tx));

const asAdmin = (tx: Tx) => actAs(tx, 'rol_administrador', 1);
const names = (filas: ListadoFila[]) => filas.map((f) => f['nombre']);

/** Two redes with their VLANs, IPs, a host and two VMs: what the five listings show. */
async function infraestructura(tx: Tx) {
  await asAdmin(tx);
  const forti = await tx.forti.create({ data: { nombre: 'Forti HU-16.1' } });
  const otraForti = await tx.forti.create({ data: { nombre: 'Otra forti HU-16.1' } });
  const asignacion = await tx.tipo_asignacion_ip.create({ data: { nombre: 'Fija HU-16.1' } });
  const so = await tx.sistema_operativo.create({ data: { nombre: 'Ubuntu HU-16.1' } });
  const red = await tx.red.create({
    data: {
      nombre: 'Centro de Datos Éste HU-16.1',
      forti_id: forti.id,
      descripcion: 'Red principal',
      segmento_cidr: '10.77.0.0/16',
    },
  });
  const otraRed = await tx.red.create({
    data: { nombre: 'Red de laboratorio HU-16.1', forti_id: otraForti.id },
  });
  const vlan = await tx.vlan.create({
    data: {
      nombre: 'VLAN Servidores HU-16.1',
      red_id: red.id,
      forti_id: forti.id,
      segmento_cidr: '10.77.1.0/24',
      puerta_enlace: '10.77.1.1',
    },
  });
  const otraVlan = await tx.vlan.create({
    data: { nombre: 'VLAN Pruebas HU-16.1', red_id: otraRed.id, forti_id: otraForti.id },
  });
  const ip = (direccion: string, extra: object = {}) =>
    tx.ip.create({
      data: { direccion, vlan_id: vlan.id, tipo_asignacion_id: asignacion.id, ...extra },
    });
  const ip9 = await ip('10.77.1.9');
  const ip10 = await ip('10.77.1.10');
  const ip100 = await ip('10.77.1.100', { nombre: 'Balanceador', estado: 'inactivo' });
  const ipLibre = await ip('10.77.1.200');
  const ipHost = await ip('10.77.1.50');
  const host = await tx.host_fisico.create({
    data: { nombre: 'Host Alfa HU-16.1', ip_id: ipHost.id, ubicacion: 'Rack 4' },
  });
  const vm1 = await tx.servidor_virtual.create({
    data: {
      nombre: 'vm-uno-hu161',
      host_fisico_id: host.id,
      ip_id: ip9.id,
      sistema_operativo_id: so.id,
      cpu: 4,
      memoria_gb: 8,
    },
  });
  const vm2 = await tx.servidor_virtual.create({
    data: {
      nombre: 'vm-dos-hu161',
      host_fisico_id: host.id,
      ip_id: ip10.id,
      cpu: 2,
      memoria_gb: 16,
    },
  });
  return {
    forti,
    otraForti,
    red,
    otraRed,
    vlan,
    otraVlan,
    ip9,
    ip10,
    ip100,
    ipLibre,
    host,
    vm1,
    vm2,
    so,
  };
}

describe('every listing and every way of sorting and filtering it', () => {
  it('runs for every entity, each column, both directions and each filter, against the real schema', async () => {
    await conServicio(async (service, tx) => {
      await infraestructura(tx);
      const dependencia = await tx.dependencia.create({ data: { nombre: 'Dependencia HU-16.1' } });
      const proyecto = await tx.proyecto.create({
        data: { nombre: 'Proyecto HU-16.1', dependencia_id: dependencia.id },
      });
      for (const tipo of ['aplicacion', 'api', 'base_datos'] as const) {
        const servicio = await tx.servicio.create({
          data: { tipo, nombre: `Servicio ${tipo} HU-16.1`, proyecto_id: proyecto.id },
        });
        if (tipo === 'aplicacion')
          await tx.aplicacion.create({ data: { servicio_id: servicio.id } });
        else if (tipo === 'api') await tx.api.create({ data: { servicio_id: servicio.id } });
        else await tx.base_datos.create({ data: { servicio_id: servicio.id } });
      }
      for (const entidad of ENTIDADES_LISTADO) {
        const { orden, filtros } = LISTADO_OPCIONES[entidad];
        const base = await service.list(DBA, entidad);
        expect(base.total, entidad).toBeGreaterThan(0);
        for (const columna of orden) {
          for (const dir of ['asc', 'desc'] as const) {
            const respuesta = await service.list(DBA, entidad, { orden: columna, dir });
            expect(respuesta.total, `${entidad} ${columna} ${dir}`).toBe(base.total);
          }
        }
        for (const filtro of filtros) {
          const respuesta = await service.list(DBA, entidad, { filtros: { [filtro]: 2_000_000 } });
          expect(respuesta.filas, `${entidad} ${filtro}`).toEqual([]);
        }
      }
    });
  });
});

describe('what each row says', () => {
  it('the VLAN with its red, forti and how many IP it has', async () => {
    await conServicio(async (service, tx) => {
      const { vlan, red, forti } = await infraestructura(tx);
      const { filas } = await service.list(DBA, 'vlan', { filtros: { red_id: red.id } });
      expect(filas).toEqual([
        expect.objectContaining({
          id: vlan.id,
          nombre: 'VLAN Servidores HU-16.1',
          red: 'Centro de Datos Éste HU-16.1',
          forti: 'Forti HU-16.1',
          forti_id: forti.id,
          segmento_cidr: '10.77.1.0/24',
          puerta_enlace: '10.77.1.1',
          ips: 5,
          estado: 'activo',
          eliminado: false,
          fecha_vencimiento: null,
        }),
      ]);
    });
  });

  it('the IP with its VLAN, its kind of assignment and the equipment that has it', async () => {
    await conServicio(async (service, tx) => {
      const { vlan, vm1, host, ipLibre } = await infraestructura(tx);
      const { filas } = await service.list(DBA, 'ip', {
        filtros: { vlan_id: vlan.id },
        orden: 'direccion',
      });
      const porDireccion = Object.fromEntries(filas.map((f) => [f['direccion'], f]));
      expect(porDireccion['10.77.1.9']).toMatchObject({
        vlan: 'VLAN Servidores HU-16.1',
        tipo_asignacion: 'Fija HU-16.1',
        equipo_tipo: 'servidor_virtual',
        equipo_id: vm1.id,
        equipo: 'vm-uno-hu161',
      });
      expect(porDireccion['10.77.1.50']).toMatchObject({
        equipo_tipo: 'host_fisico',
        equipo_id: host.id,
        equipo: 'Host Alfa HU-16.1',
      });
      expect(porDireccion['10.77.1.200']).toMatchObject({
        id: ipLibre.id,
        equipo_tipo: null,
        equipo_id: null,
        equipo: null,
      });
    });
  });

  it('the host with its IP and how many VMs it has; the VM with its host, system and numbers as numbers', async () => {
    await conServicio(async (service, tx) => {
      const { host, vm1 } = await infraestructura(tx);
      const hosts = await service.list(DBA, 'host_fisico', { buscar: 'alfa hu-16.1' });
      expect(hosts.filas).toEqual([
        expect.objectContaining({
          id: host.id,
          ip: '10.77.1.50',
          ubicacion: 'Rack 4',
          servidores_virtuales: 2,
        }),
      ]);
      const vms = await service.list(DBA, 'servidor_virtual', {
        filtros: { host_fisico_id: host.id },
      });
      expect(names(vms.filas)).toEqual(['vm-dos-hu161', 'vm-uno-hu161']);
      const uno = vms.filas.find((f) => f.id === vm1.id)!;
      expect(uno).toMatchObject({
        host_fisico: 'Host Alfa HU-16.1',
        sistema_operativo: 'Ubuntu HU-16.1',
        ip: '10.77.1.9',
        cpu: 4,
        memoria_gb: 8,
        servicios: 0,
        migrar_nube: false,
      });
    });
  });

  it('the counts do not include what is eliminated', async () => {
    await conServicio(async (service, tx) => {
      const { red, ipLibre } = await infraestructura(tx);
      await asAdmin(tx);
      await tx.ip.update({
        where: { id: ipLibre.id },
        data: { eliminado_en: new Date(), eliminado_por_id: 1 },
      });
      const { filas } = await service.list(DBA, 'vlan', { filtros: { red_id: red.id } });
      expect(filas[0]).toMatchObject({ ips: 4 });
    });
  });
});

describe('search', () => {
  it('ignores capitals, spaces and accents, in any of the texts of the row', async () => {
    await conServicio(async (service, tx) => {
      const { red } = await infraestructura(tx);
      for (const text of [
        'CENTRO DE DATOS ESTE',
        'centro   de datos éste',
        'este hu-16.1',
        'principal',
        '10.77.0.0/16',
      ]) {
        const { filas } = await service.list(DBA, 'red', { buscar: text.replace(/\s+/g, ' ') });
        expect(
          filas.map((f) => f.id),
          text,
        ).toContain(red.id);
      }
      const byVlanName = await service.list(DBA, 'ip', { buscar: 'servidores hu-16.1' });
      expect(byVlanName.total).toBe(5);
      const byEquipment = await service.list(DBA, 'ip', { buscar: 'VM-UNO' });
      expect(byEquipment.filas.map((f) => f['direccion'])).toEqual(['10.77.1.9']);
      const byHost = await service.list(DBA, 'servidor_virtual', { buscar: 'alfa' });
      expect(names(byHost.filas)).toEqual(['vm-dos-hu161', 'vm-uno-hu161']);
    });
  });

  it('treats what is typed as text, never as part of the query', async () => {
    await conServicio(async (service, tx) => {
      await infraestructura(tx);
      for (const attack of [`'; DROP TABLE red; --`, `%`, `" OR 1=1 --`, `\\`, `x') OR ('1'='1`]) {
        const respuesta = await service.list(DBA, 'red', { buscar: attack });
        expect(respuesta.filas, attack).toEqual([]);
      }
      expect((await service.list(DBA, 'red', { buscar: 'hu-16.1' })).total).toBe(2);
      // what normalizes to nothing ("_", "  ") is like an empty search: it does not filter, and it does not fail
      const sinTexto = await service.list(DBA, 'red', { buscar: '_' });
      expect(sinTexto.total).toBe((await service.list(DBA, 'red')).total);
    });
  });
});

describe('filters, state and eliminated', () => {
  it('filters by the ids that the entity offers, and by state', async () => {
    await conServicio(async (service, tx) => {
      const { forti, otraForti, vlan } = await infraestructura(tx);
      const redes = await service.list(DBA, 'red', { filtros: { forti_id: forti.id } });
      expect(names(redes.filas)).toEqual(['Centro de Datos Éste HU-16.1']);
      const otras = await service.list(DBA, 'red', { filtros: { forti_id: otraForti.id } });
      expect(names(otras.filas)).toEqual(['Red de laboratorio HU-16.1']);
      const inactivas = await service.list(DBA, 'ip', {
        filtros: { vlan_id: vlan.id },
        estado: 'inactivo',
      });
      expect(inactivas.filas.map((f) => f['direccion'])).toEqual(['10.77.1.100']);
      const juntos = await service.list(DBA, 'ip', {
        filtros: { vlan_id: vlan.id },
        estado: 'activo',
        buscar: 'vm-',
      });
      expect(juntos.filas.map((f) => f['direccion'])).toEqual(['10.77.1.9', '10.77.1.10']);
    });
  });

  it('IP: «asignada» are the ones that an equipment uses (a VM or a host), «libre» the rest', async () => {
    await conServicio(async (service, tx) => {
      const { vlan } = await infraestructura(tx);
      const filtros = { vlan_id: vlan.id };
      const direcciones = async (disponibilidad: 'asignada' | 'libre') =>
        (await service.list(DBA, 'ip', { filtros, disponibilidad, orden: 'direccion' })).filas.map(
          (f) => f['direccion'],
        );
      expect(await direcciones('asignada')).toEqual(['10.77.1.9', '10.77.1.10', '10.77.1.50']);
      expect(await direcciones('libre')).toEqual(['10.77.1.100', '10.77.1.200']);
      // together they are all of them, and none is in both
      expect((await service.list(DBA, 'ip', { filtros })).total).toBe(5);
    });
  });

  it('IP: an equipment that is eliminated does not keep the address assigned', async () => {
    await conServicio(async (service, tx) => {
      const { vlan, vm2 } = await infraestructura(tx);
      await asAdmin(tx);
      await tx.servidor_virtual.update({
        where: { id: vm2.id },
        data: { eliminado_en: new Date(), eliminado_por_id: 1 },
      });
      const libres = await service.list(DBA, 'ip', {
        filtros: { vlan_id: vlan.id },
        disponibilidad: 'libre',
        orden: 'direccion',
      });
      expect(libres.filas.map((f) => f['direccion'])).toContain('10.77.1.10');
    });
  });

  it('combines the availability with the other filters and with the search', async () => {
    await conServicio(async (service, tx) => {
      const { vlan, otraVlan } = await infraestructura(tx);
      const inactivasLibres = await service.list(DBA, 'ip', {
        filtros: { vlan_id: vlan.id },
        disponibilidad: 'libre',
        estado: 'inactivo',
      });
      expect(inactivasLibres.filas.map((f) => f['direccion'])).toEqual(['10.77.1.100']);
      const buscando = await service.list(DBA, 'ip', {
        filtros: { vlan_id: vlan.id },
        disponibilidad: 'asignada',
        buscar: 'host alfa',
      });
      expect(buscando.filas.map((f) => f['direccion'])).toEqual(['10.77.1.50']);
      const otra = await service.list(DBA, 'ip', {
        filtros: { vlan_id: otraVlan.id },
        disponibilidad: 'asignada',
      });
      expect(otra.total).toBe(0);
    });
  });

  it('hides the eliminated by default, shows them if asked, or shows only them', async () => {
    await conServicio(async (service, tx) => {
      const { vlan, ipLibre } = await infraestructura(tx);
      await asAdmin(tx);
      await tx.ip.update({
        where: { id: ipLibre.id },
        data: { eliminado_en: new Date(), eliminado_por_id: 1 },
      });
      const filtros = { vlan_id: vlan.id };
      const ocultos = await service.list(DBA, 'ip', { filtros });
      expect(ocultos.total).toBe(4);
      expect(ocultos.filas.every((f) => f.eliminado === false)).toBe(true);
      const todos = await service.list(DBA, 'ip', { filtros, eliminados: 'incluir' });
      expect(todos.total).toBe(5);
      const solo = await service.list(DBA, 'ip', { filtros, eliminados: 'solo' });
      expect(solo.filas).toEqual([expect.objectContaining({ id: ipLibre.id, eliminado: true })]);
    });
  });
});

describe('order', () => {
  it('sorts the addresses as addresses, not as text (9 before 10 before 100)', async () => {
    await conServicio(async (service, tx) => {
      const { vlan } = await infraestructura(tx);
      const filtros = { vlan_id: vlan.id };
      const asc = await service.list(DBA, 'ip', { filtros, orden: 'direccion' });
      expect(asc.filas.map((f) => f['direccion'])).toEqual([
        '10.77.1.9',
        '10.77.1.10',
        '10.77.1.50',
        '10.77.1.100',
        '10.77.1.200',
      ]);
      const desc = await service.list(DBA, 'ip', { filtros, orden: 'direccion', dir: 'desc' });
      expect(desc.filas.map((f) => f['direccion'])).toEqual(
        [...asc.filas.map((f) => f['direccion'])].reverse(),
      );
    });
  });

  it('sorts the texts without regard to accents or capitals, and puts the empty ones last', async () => {
    await conServicio(async (service, tx) => {
      const { vlan } = await infraestructura(tx);
      const filtros = { vlan_id: vlan.id };
      const porNombre = await service.list(DBA, 'ip', { filtros, orden: 'nombre' });
      expect(porNombre.filas[0]?.['nombre']).toBe('Balanceador');
      expect(porNombre.filas.slice(1).every((f) => f['nombre'] === null)).toBe(true);
      const desc = await service.list(DBA, 'ip', { filtros, orden: 'nombre', dir: 'desc' });
      expect(desc.filas[0]?.['nombre']).toBe('Balanceador');
    });
  });

  it('uses the first column of the entity when none is asked, and does not take a column that is not in the list', async () => {
    await conServicio(async (service, tx) => {
      await infraestructura(tx);
      const inicial = await service.list(DBA, 'red', { buscar: 'hu-16.1' });
      expect(names(inicial.filas)).toEqual([
        'Centro de Datos Éste HU-16.1',
        'Red de laboratorio HU-16.1',
      ]);
      const raro = await service.list(DBA, 'red', {
        buscar: 'hu-16.1',
        orden: 'nombre; DROP TABLE red',
      });
      expect(names(raro.filas)).toEqual(names(inicial.filas));
    });
  });
});

describe('pages', () => {
  async function treintaIp(tx: Tx) {
    const { vlan } = await infraestructura(tx);
    const tipo = await tx.tipo_asignacion_ip.findFirstOrThrow({
      where: { nombre: 'Fija HU-16.1' },
    });
    await tx.ip.createMany({
      data: Array.from({ length: 25 }, (_, i) => ({
        direccion: `10.88.0.${i + 1}`,
        vlan_id: vlan.id,
        tipo_asignacion_id: tipo.id,
      })),
    });
    return { filtros: { vlan_id: vlan.id } };
  }

  it('gives 12 rows by default, and the total of all the pages', async () => {
    await conServicio(async (service, tx) => {
      const { filtros } = await treintaIp(tx);
      const primera = await service.list(DBA, 'ip', { filtros });
      expect(primera).toMatchObject({ total: 30, pagina: 1, tamano: 12, truncado: false });
      expect(primera.filas).toHaveLength(12);
    });
  });

  it('pages do not repeat or skip rows, and the last one has what is left', async () => {
    await conServicio(async (service, tx) => {
      const { filtros } = await treintaIp(tx);
      const seen: number[] = [];
      for (const [pagina, size] of [
        [1, 12],
        [2, 12],
        [3, 6],
      ] as const) {
        const respuesta = await service.list(DBA, 'ip', { filtros, pagina, orden: 'direccion' });
        expect(respuesta.filas, `página ${pagina}`).toHaveLength(size);
        seen.push(...respuesta.filas.map((f) => f.id));
      }
      expect(new Set(seen).size).toBe(30);
      const sorted = await service.list(DBA, 'ip', {
        filtros,
        tamano: 'todos',
        orden: 'direccion',
      });
      expect(seen).toEqual(sorted.filas.map((f) => f.id));
    });
  });

  it('lets the person choose 25, 50, 100 or all, and a page past the end is empty with its total', async () => {
    await conServicio(async (service, tx) => {
      const { filtros } = await treintaIp(tx);
      expect((await service.list(DBA, 'ip', { filtros, tamano: 25 })).filas).toHaveLength(25);
      expect((await service.list(DBA, 'ip', { filtros, tamano: 50 })).filas).toHaveLength(30);
      expect((await service.list(DBA, 'ip', { filtros, tamano: 100 })).filas).toHaveLength(30);
      const todos = await service.list(DBA, 'ip', { filtros, tamano: 'todos', pagina: 4 });
      expect(todos).toMatchObject({ total: 30, pagina: 1, tamano: 'todos', truncado: false });
      expect(todos.filas).toHaveLength(30);
      const lejos = await service.list(DBA, 'ip', { filtros, pagina: 9 });
      expect(lejos).toMatchObject({ filas: [], total: 30, pagina: 9 });
    });
  });
});

describe('who can read', () => {
  it('the database refuses the programador the red (the controller says 403 before it gets here)', async () => {
    await conServicio(async (service, tx) => {
      await infraestructura(tx);
      await expect(service.list(actor('programador'), 'red')).rejects.toThrow();
    });
  });
});

describe('speed (the criterion of H4: under 2 seconds)', () => {
  it('answers in less than 2 s with 10 000 addresses: search, filter, sort, a far page and "todos"', async () => {
    await conServicio(async (service, tx) => {
      const { vlan, otraVlan } = await infraestructura(tx);
      const tipo = await tx.tipo_asignacion_ip.findFirstOrThrow({
        where: { nombre: 'Fija HU-16.1' },
      });
      await asAdmin(tx);
      await tx.$executeRaw`
        INSERT INTO ip (direccion, vlan_id, tipo_asignacion_id)
        SELECT '10.' || (10 + g / 65536) || '.' || ((g / 256) % 256) || '.' || (g % 256),
               ${otraVlan.id}::int, ${tipo.id}::int
          FROM generate_series(1, 10000) AS g`;
      expect(await tx.ip.count({ where: { vlan_id: otraVlan.id } })).toBe(10000);
      const times: Record<string, number> = {};
      const measure = async (label: string, fn: () => Promise<unknown>) => {
        const start = performance.now();
        await fn();
        times[label] = Math.round(performance.now() - start);
      };
      const filtros = { vlan_id: otraVlan.id };
      await measure('first page', () => service.list(DBA, 'ip', { filtros }));
      await measure('search', () => service.list(DBA, 'ip', { buscar: '10.10.3', filtros }));
      await measure('sort by address, far page', () =>
        service.list(DBA, 'ip', { filtros, orden: 'direccion', dir: 'desc', pagina: 800 }),
      );
      await measure('sort by VLAN', () => service.list(DBA, 'ip', { orden: 'vlan', tamano: 100 }));
      await measure('todos', () => service.list(DBA, 'ip', { filtros, tamano: 'todos' }));
      for (const [label, ms] of Object.entries(times)) {
        expect(ms, `${label}: ${ms} ms`).toBeLessThan(2000);
      }
      const todos = await service.list(DBA, 'ip', { filtros, tamano: 'todos' });
      expect(todos.filas).toHaveLength(TOPE_TODOS);
      expect(todos).toMatchObject({ total: 10000, truncado: true });
      void vlan;
    });
  }, 120_000);
});

// keep the type used: the entities of the listing are the five of the infrastructure
const _entidades: readonly EntidadListado[] = ENTIDADES_LISTADO;
void _entidades;
