// The nine types of the inventory, each with what is needed to create it (the records its alta points to) and how to
// read its state back. Shared by the specs that go through all of them (HU-44.1, HU-45).
import type { EntidadListado } from '@inventario/shared';
import type { AltaInput } from '../../src/inventario/alta/alta.dto.js';
import type { SessionUser } from '../../src/auth/session.service.js';
import type { AltaService } from '../../src/inventario/alta/alta.service.js';
import { actAs, type Tx } from './transaction.ts';

const DBA = { usuarioId: 1, rol: 'trabajador' } as SessionUser;

/** What each type needs to exist before it: the records that its alta points to. */
export async function apoyos(service: AltaService, tx: Tx) {
  await actAs(tx, 'rol_administrador', 1);
  const forti = await tx.forti.create({ data: { nombre: 'Forti HU-44.1' } });
  const dependencia = await tx.dependencia.create({ data: { nombre: 'Dependencia HU-44.1' } });
  const tipo = await tx.tipo_asignacion_ip.create({ data: { nombre: 'Tipo HU-44.1' } });
  const proyecto = await service.crear(DBA, {
    entidad: 'proyecto',
    datos: { nombre: 'Proyecto base HU-44.1', dependencia: { id: dependencia.id }, activo: true },
  } as AltaInput);
  const red = await service.crear(DBA, {
    entidad: 'red',
    datos: { nombre: 'Red base HU-44.1', forti: { id: forti.id }, activo: true },
  } as AltaInput);
  const vlan = await service.crear(DBA, {
    entidad: 'vlan',
    datos: { nombre: 'VLAN base HU-44.1', forti: { id: forti.id }, redId: red.id, activo: true },
  } as AltaInput);
  const host = await service.crear(DBA, {
    entidad: 'host_fisico',
    datos: { nombre: 'host-base.hu441.test', activo: true },
  } as AltaInput);
  return {
    forti,
    tipo,
    dependenciaId: dependencia.id,
    proyectoId: proyecto.id,
    redId: red.id,
    vlanId: vlan.id,
    hostId: host.id,
  };
}

export type Apoyos = Awaited<ReturnType<typeof apoyos>>;

/** The alta of each type with the state and the notes that are given, and how to read the state back. */
export const TIPOS: {
  nombre: string;
  entidad: EntidadListado;
  alta: (a: Apoyos, comun: { activo: boolean; notas?: string }) => AltaInput;
  leer: (tx: Tx, id: number) => Promise<{ estado: string; notas: string | null } | null>;
}[] = [
  {
    nombre: 'red',
    entidad: 'red',
    alta: (a, c) =>
      ({
        entidad: 'red',
        datos: { nombre: 'Red HU-44.1', forti: { id: a.forti.id }, ...c },
      }) as AltaInput,
    leer: (tx, id) => tx.red.findUnique({ where: { id }, select: { estado: true, notas: true } }),
  },
  {
    nombre: 'vlan',
    entidad: 'vlan',
    alta: (a, c) =>
      ({
        entidad: 'vlan',
        datos: { nombre: 'VLAN HU-44.1', forti: { id: a.forti.id }, redId: a.redId, ...c },
      }) as AltaInput,
    leer: (tx, id) => tx.vlan.findUnique({ where: { id }, select: { estado: true, notas: true } }),
  },
  {
    nombre: 'ip',
    entidad: 'ip',
    alta: (a, c) =>
      ({
        entidad: 'ip',
        datos: {
          direccion: '10.44.1.10',
          vlanId: a.vlanId,
          tipoAsignacion: { id: a.tipo.id },
          ...c,
        },
      }) as AltaInput,
    leer: (tx, id) => tx.ip.findUnique({ where: { id }, select: { estado: true, notas: true } }),
  },
  {
    nombre: 'host físico',
    entidad: 'host_fisico',
    alta: (_a, c) =>
      ({ entidad: 'host_fisico', datos: { nombre: 'host-hu441.test', ...c } }) as AltaInput,
    leer: (tx, id) =>
      tx.host_fisico.findUnique({ where: { id }, select: { estado: true, notas: true } }),
  },
  {
    nombre: 'servidor virtual',
    entidad: 'servidor_virtual',
    alta: (a, c) =>
      ({
        entidad: 'servidor_virtual',
        datos: {
          nombre: 'vm-hu441',
          hostFisicoId: a.hostId,
          migrarNube: false,
          convertirContenedor: false,
          ...c,
        },
      }) as AltaInput,
    leer: (tx, id) =>
      tx.servidor_virtual.findUnique({ where: { id }, select: { estado: true, notas: true } }),
  },
  {
    nombre: 'proyecto',
    entidad: 'proyecto',
    alta: (a, c) =>
      ({
        entidad: 'proyecto',
        datos: { nombre: 'Proyecto HU-44.1', dependencia: { id: a.dependenciaId }, ...c },
      }) as AltaInput,
    leer: (tx, id) =>
      tx.proyecto.findUnique({ where: { id }, select: { estado: true, notas: true } }),
  },
  ...(['aplicacion', 'api'] as const).map((entidad) => ({
    nombre: entidad === 'api' ? 'API' : 'aplicación',
    entidad,
    alta: (a: Apoyos, c: { activo: boolean; notas?: string }) =>
      ({
        entidad,
        datos: { nombre: 'Servicio HU-44.1', proyectoId: a.proyectoId, ...c },
      }) as AltaInput,
    leer: (tx: Tx, id: number) =>
      tx.servicio.findUnique({ where: { id }, select: { estado: true, notas: true } }),
  })),
  {
    nombre: 'base de datos',
    entidad: 'base_datos',
    alta: (a, c) =>
      ({
        entidad: 'base_datos',
        datos: { nombre: 'BD HU-44.1', proyectoId: a.proyectoId, respaldos: [], ...c },
      }) as AltaInput,
    leer: (tx, id) =>
      tx.servicio.findUnique({ where: { id }, select: { estado: true, notas: true } }),
  },
];
