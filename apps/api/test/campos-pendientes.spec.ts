// The expected fields of a record (HU-18, D-119) against the real database: what the listing says is missing, what the
// detail says, and the filter «Con campos pendientes». Every test builds its data as administrador inside a transaction
// that ends in ROLLBACK. A statement that the database rejects aborts the transaction, so the test that provokes one
// ends with it.
import { afterAll, describe, expect, it } from 'vitest';
import { ENTIDADES_LISTADO, type EntidadListado } from '@inventario/shared';
import type { SessionUser } from '../src/auth/session.service.js';
import { CAMPOS_PENDIENTES } from '../src/inventario/campos-pendientes.js';
import { DetalleService } from '../src/inventario/detalle/detalle.service.js';
import { ListadoService } from '../src/listados/listado.service.js';
import { actAs, closeDatabase, inRollback, transactionOver, type Tx } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;
const DBA = { usuarioId: 1, rol: 'trabajador' } as SessionUser;

const conServicios = <T>(
  fn: (listado: ListadoService, detalle: DetalleService, tx: Tx) => Promise<T>,
) =>
  inRollback(ADMIN, async (tx) => {
    const transaction = transactionOver(tx);
    return fn(new ListadoService(transaction), new DetalleService(transaction), tx);
  });

const asAdmin = (tx: Tx) => actAs(tx, 'rol_administrador', 1);

async function base(tx: Tx) {
  await asAdmin(tx);
  const forti = await tx.forti.create({ data: { nombre: 'Forti HU-18' } });
  const red = await tx.red.create({ data: { nombre: 'Red HU-18', forti_id: forti.id } });
  const vlan = await tx.vlan.create({
    data: {
      nombre: 'VLAN HU-18',
      red_id: red.id,
      forti_id: forti.id,
      segmento_cidr: '10.99.1.0/24',
    },
  });
  const tipo = async (nombre: string) =>
    tx.tipo_asignacion_ip.findFirstOrThrow({ where: { nombre } });
  const ip = async (direccion: string, tipoNombre: string, extra: object = {}) =>
    tx.ip.create({
      data: {
        direccion,
        vlan_id: vlan.id,
        tipo_asignacion_id: (await tipo(tipoNombre)).id,
        nombre: 'Con nombre',
        ...extra,
      },
    });
  return { forti, red, vlan, ip };
}

/** The keys of what is missing, as the listing says it, for one record. */
async function pendientesEnListado(listado: ListadoService, entidad: EntidadListado, id: number) {
  const { filas } = await listado.list(DBA, entidad, { tamano: 'todos', eliminados: 'incluir' });
  return filas.find((f) => f.id === id)?.pendientes;
}

describe('the registry', () => {
  it('has an entry for every entity, and every key is written once', () => {
    expect(Object.keys(CAMPOS_PENDIENTES).sort()).toEqual([...ENTIDADES_LISTADO].sort());
    for (const entidad of ENTIDADES_LISTADO) {
      const claves = CAMPOS_PENDIENTES[entidad].map((c) => c.clave);
      expect(new Set(claves).size, entidad).toBe(claves.length);
    }
  });

  it('the fields of docs/12-atributos.md, no more and no less', () => {
    const claves = (e: EntidadListado) => CAMPOS_PENDIENTES[e].map((c) => c.clave);
    expect(claves('red')).toEqual([]);
    expect(claves('vlan')).toEqual(['segmento_cidr']);
    expect(claves('ip')).toEqual(['nombre', 'asignada_a']);
    expect(claves('host_fisico')).toEqual(['descripcion', 'ip']);
    expect(claves('servidor_virtual')).toEqual(['cpu', 'memoria_gb', 'sistema_operativo', 'ip']);
  });
});

describe('red', () => {
  it('has nothing expected: never pending, and the filter finds none', async () => {
    await conServicios(async (listado, detalle, tx) => {
      const { red } = await base(tx);
      expect(await pendientesEnListado(listado, 'red', red.id)).toEqual([]);
      expect((await detalle.get(DBA, 'red', red.id)).pendientes).toEqual([]);
      const conPendientes = await listado.list(DBA, 'red', { pendientes: true });
      expect(conPendientes.total).toBe(0);
    });
  });
});

describe('vlan', () => {
  it('is missing its segment when it is empty, or only spaces', async () => {
    await conServicios(async (listado, detalle, tx) => {
      const { red, forti, vlan } = await base(tx);
      expect(await pendientesEnListado(listado, 'vlan', vlan.id)).toEqual([]);
      const sin = await tx.vlan.create({
        data: { nombre: 'Sin segmento', red_id: red.id, forti_id: forti.id },
      });
      expect(await pendientesEnListado(listado, 'vlan', sin.id)).toEqual(['segmento_cidr']);
      expect((await detalle.get(DBA, 'vlan', sin.id)).pendientes).toEqual(['segmento_cidr']);
    });
  });
});

describe('ip', () => {
  it('a complete one of a type that needs no equipment has nothing pending', async () => {
    await conServicios(async (listado, detalle, tx) => {
      const { ip } = await base(tx);
      const usuario = await ip('10.99.1.10', 'Usuario');
      expect(await pendientesEnListado(listado, 'ip', usuario.id)).toEqual([]);
      expect((await detalle.get(DBA, 'ip', usuario.id)).pendientes).toEqual([]);
    });
  });

  it('without a name it is missing the name', async () => {
    await conServicios(async (listado, _detalle, tx) => {
      const { ip } = await base(tx);
      const sinNombre = await ip('10.99.1.11', 'Usuario', { nombre: null });
      const enBlanco = await ip('10.99.1.12', 'Usuario', { nombre: '   ' });
      expect(await pendientesEnListado(listado, 'ip', sinNombre.id)).toEqual(['nombre']);
      expect(await pendientesEnListado(listado, 'ip', enBlanco.id)).toEqual(['nombre']);
    });
  });

  it('of the type «Servidor virtual» it is missing «Asignada a» until a virtual server has it', async () => {
    await conServicios(async (listado, detalle, tx) => {
      const { ip } = await base(tx);
      const host = await tx.host_fisico.create({ data: { nombre: 'Host HU-18' } });
      const suelta = await ip('10.99.1.20', 'Servidor virtual');
      expect(await pendientesEnListado(listado, 'ip', suelta.id)).toEqual(['asignada_a']);
      expect((await detalle.get(DBA, 'ip', suelta.id)).pendientes).toEqual(['asignada_a']);

      const vm = await tx.servidor_virtual.create({
        data: { nombre: 'vm-hu18', host_fisico_id: host.id, ip_id: suelta.id },
      });
      expect(await pendientesEnListado(listado, 'ip', suelta.id)).toEqual([]);

      // when the VM goes, the address is free again and the field is pending again
      await tx.servidor_virtual.update({
        where: { id: vm.id },
        data: { eliminado_en: new Date() },
      });
      expect(await pendientesEnListado(listado, 'ip', suelta.id)).toEqual(['asignada_a']);
    });
  });

  it('of the type «Host físico» it needs a host, and a virtual server does not count', async () => {
    await conServicios(async (listado, _detalle, tx) => {
      const { ip } = await base(tx);
      const host = await tx.host_fisico.create({ data: { nombre: 'Host HU-18' } });
      const deHost = await ip('10.99.1.30', 'Host físico');
      expect(await pendientesEnListado(listado, 'ip', deHost.id)).toEqual(['asignada_a']);
      await tx.host_fisico.update({ where: { id: host.id }, data: { ip_id: deHost.id } });
      expect(await pendientesEnListado(listado, 'ip', deHost.id)).toEqual([]);

      // a «Host físico» address that a virtual server has is not in the equipment that its type says
      const equivocada = await ip('10.99.1.31', 'Host físico');
      await tx.servidor_virtual.create({
        data: { nombre: 'vm-equivocada', host_fisico_id: host.id, ip_id: equivocada.id },
      });
      expect(await pendientesEnListado(listado, 'ip', equivocada.id)).toEqual(['asignada_a']);
    });
  });

  it('a type that needs no equipment is never missing «Asignada a», with or without one', async () => {
    await conServicios(async (listado, _detalle, tx) => {
      const { ip } = await base(tx);
      for (const [i, tipo] of ['Usuario', 'Impresora', 'Otro'].entries()) {
        const registro = await ip(`10.99.1.4${i}`, tipo);
        expect(await pendientesEnListado(listado, 'ip', registro.id), tipo).toEqual([]);
      }
    });
  });

  it('can be missing both things, in the order of the registry', async () => {
    await conServicios(async (listado, _detalle, tx) => {
      const { ip } = await base(tx);
      const ambas = await ip('10.99.1.50', 'Servidor virtual', { nombre: null });
      expect(await pendientesEnListado(listado, 'ip', ambas.id)).toEqual(['nombre', 'asignada_a']);
    });
  });
});

describe('host_fisico', () => {
  it('is missing its description and its address', async () => {
    await conServicios(async (listado, detalle, tx) => {
      const { ip } = await base(tx);
      const direccion = await ip('10.99.1.60', 'Host físico');
      const vacio = await tx.host_fisico.create({ data: { nombre: 'Vacío HU-18' } });
      const completo = await tx.host_fisico.create({
        data: { nombre: 'Completo HU-18', descripcion: 'Dell R740', ip_id: direccion.id },
      });
      expect(await pendientesEnListado(listado, 'host_fisico', vacio.id)).toEqual([
        'descripcion',
        'ip',
      ]);
      expect(await pendientesEnListado(listado, 'host_fisico', completo.id)).toEqual([]);
      expect((await detalle.get(DBA, 'host_fisico', vacio.id)).pendientes).toEqual([
        'descripcion',
        'ip',
      ]);
    });
  });

  it('only the address is missing when it has a description', async () => {
    await conServicios(async (listado, _detalle, tx) => {
      await base(tx);
      const host = await tx.host_fisico.create({ data: { nombre: 'Sin IP', descripcion: 'Dell' } });
      expect(await pendientesEnListado(listado, 'host_fisico', host.id)).toEqual(['ip']);
    });
  });
});

describe('servidor_virtual', () => {
  it('is missing cpu, memory, operating system and address', async () => {
    await conServicios(async (listado, detalle, tx) => {
      const { ip } = await base(tx);
      const host = await tx.host_fisico.create({ data: { nombre: 'Host HU-18' } });
      const so = await tx.sistema_operativo.create({ data: { nombre: 'Ubuntu HU-18' } });
      const direccion = await ip('10.99.1.70', 'Servidor virtual');
      const vacio = await tx.servidor_virtual.create({
        data: { nombre: 'vm-vacia', host_fisico_id: host.id },
      });
      const completo = await tx.servidor_virtual.create({
        data: {
          nombre: 'vm-completa',
          host_fisico_id: host.id,
          cpu: 4,
          memoria_gb: 8,
          sistema_operativo_id: so.id,
          ip_id: direccion.id,
        },
      });
      expect(await pendientesEnListado(listado, 'servidor_virtual', vacio.id)).toEqual([
        'cpu',
        'memoria_gb',
        'sistema_operativo',
        'ip',
      ]);
      expect(await pendientesEnListado(listado, 'servidor_virtual', completo.id)).toEqual([]);
      expect((await detalle.get(DBA, 'servidor_virtual', completo.id)).pendientes).toEqual([]);
    });
  });

  it('a field that is not expected (disks, docker) does not make it pending', async () => {
    await conServicios(async (listado, _detalle, tx) => {
      const { ip } = await base(tx);
      const host = await tx.host_fisico.create({ data: { nombre: 'Host HU-18' } });
      const so = await tx.sistema_operativo.create({ data: { nombre: 'Ubuntu HU-18' } });
      const direccion = await ip('10.99.1.80', 'Servidor virtual');
      const vm = await tx.servidor_virtual.create({
        data: {
          nombre: 'vm-sin-discos',
          host_fisico_id: host.id,
          cpu: 2,
          memoria_gb: 4,
          sistema_operativo_id: so.id,
          ip_id: direccion.id,
        },
      });
      expect(await pendientesEnListado(listado, 'servidor_virtual', vm.id)).toEqual([]);
    });
  });
});

describe('the filter «con campos pendientes»', () => {
  it('leaves only the records that are missing something, and the total is theirs', async () => {
    await conServicios(async (listado, _detalle, tx) => {
      const { red, forti, vlan } = await base(tx);
      const sin1 = await tx.vlan.create({
        data: { nombre: 'Sin A', red_id: red.id, forti_id: forti.id },
      });
      const sin2 = await tx.vlan.create({
        data: { nombre: 'Sin B', red_id: red.id, forti_id: forti.id },
      });
      const respuesta = await listado.list(DBA, 'vlan', { pendientes: true, orden: 'nombre' });
      expect(respuesta.filas.map((f) => f.id)).toEqual([sin1.id, sin2.id]);
      expect(respuesta.total).toBe(2);
      expect(respuesta.filas.map((f) => f.id)).not.toContain(vlan.id);
    });
  });

  it('is the same set that the column says: a row has pendientes exactly when the filter finds it', async () => {
    await conServicios(async (listado, _detalle, tx) => {
      const { ip, red, forti } = await base(tx);
      await ip('10.99.2.1', 'Usuario', { nombre: null });
      await ip('10.99.2.2', 'Servidor virtual');
      await ip('10.99.2.3', 'Otro');
      await tx.vlan.create({ data: { nombre: 'Sin cidr', red_id: red.id, forti_id: forti.id } });
      await tx.host_fisico.create({ data: { nombre: 'Host vacío' } });
      for (const entidad of ENTIDADES_LISTADO) {
        const todos = await listado.list(DBA, entidad, { tamano: 'todos', eliminados: 'incluir' });
        const filtrados = await listado.list(DBA, entidad, {
          tamano: 'todos',
          eliminados: 'incluir',
          pendientes: true,
        });
        const esperados = todos.filas.filter((f) => f.pendientes.length > 0).map((f) => f.id);
        expect(filtrados.filas.map((f) => f.id).sort(), entidad).toEqual([...esperados].sort());
        expect(filtrados.total, entidad).toBe(esperados.length);
      }
    });
  });

  it('combines with the other filters and with the search', async () => {
    await conServicios(async (listado, _detalle, tx) => {
      const { ip, vlan } = await base(tx);
      await ip('10.99.3.1', 'Usuario', { nombre: null });
      await ip('10.99.3.2', 'Usuario', { nombre: null, estado: 'inactivo' });
      await ip('10.99.3.3', 'Usuario');
      const inactivas = await listado.list(DBA, 'ip', {
        pendientes: true,
        estado: 'inactivo',
        filtros: { vlan_id: vlan.id },
      });
      expect(inactivas.filas.map((f) => f['direccion'])).toEqual(['10.99.3.2']);
      const buscando = await listado.list(DBA, 'ip', { pendientes: true, buscar: '10.99.3.1' });
      expect(buscando.filas.map((f) => f['direccion'])).toEqual(['10.99.3.1']);
    });
  });

  it('an eliminated record is pending too, and shows with the eliminated', async () => {
    await conServicios(async (listado, _detalle, tx) => {
      const { red, forti } = await base(tx);
      const vieja = await tx.vlan.create({
        data: { nombre: 'Vieja', red_id: red.id, forti_id: forti.id },
      });
      await tx.vlan.update({ where: { id: vieja.id }, data: { eliminado_en: new Date() } });
      const ocultas = await listado.list(DBA, 'vlan', { pendientes: true });
      expect(ocultas.filas.map((f) => f.id)).not.toContain(vieja.id);
      const todas = await listado.list(DBA, 'vlan', { pendientes: true, eliminados: 'incluir' });
      expect(todas.filas.find((f) => f.id === vieja.id)).toMatchObject({
        eliminado: true,
        pendientes: ['segmento_cidr'],
      });
    });
  });
});

describe('the virtual server of an aplicacion and an API', () => {
  // With the values that the seed of the catalog really has
  it.each([
    ['Contenedores (Docker/K8s)', true],
    ['Standalone (VM/Físico)', true],
    ['Serverless', false],
    ['PaaS', false],
  ])('deployed as «%s» it is expected: %s', async (nombre, esperado) => {
    await conServicios(async (listado, detalle, tx) => {
      await asAdmin(tx);
      const dependencia = await tx.dependencia.create({ data: { nombre: 'Dependencia HU-18' } });
      const proyecto = await tx.proyecto.create({
        data: { nombre: 'Proyecto HU-18', dependencia_id: dependencia.id },
      });
      const despliegue = await tx.despliegue.findFirstOrThrow({ where: { nombre } });
      for (const tipo of ['aplicacion', 'api'] as const) {
        const servicio = await tx.servicio.create({
          data: { nombre: `${tipo} HU-18`, tipo, proyecto_id: proyecto.id },
        });
        const data = { servicio_id: servicio.id, despliegue_id: despliegue.id };
        if (tipo === 'aplicacion') await tx.aplicacion.create({ data });
        else await tx.api.create({ data });

        const enListado = await pendientesEnListado(listado, tipo, servicio.id);
        expect(enListado?.includes('servidor_virtual'), tipo).toBe(esperado);
        const enDetalle = (await detalle.get(DBA, tipo, servicio.id)).pendientes;
        expect(enDetalle.includes('servidor_virtual'), tipo).toBe(esperado);
      }
    });
  });
});
