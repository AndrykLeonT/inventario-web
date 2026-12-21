// The state and the notes of the alta, the same in the nine types (HU-44.1): «activo: false» creates the record
// inactive, the notes are saved as they were written (or left empty), and the programador cannot create any of them.
// Real database and real roles; every test ends in ROLLBACK.
import { afterAll, describe, expect, it } from 'vitest';
import type { AltaInput } from '../src/inventario/alta/alta.dto.js';
import type { SessionUser } from '../src/auth/session.service.js';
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

/** What each type needs to exist before it: the records that its alta points to. */
async function apoyos(service: AltaService, tx: Tx) {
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

type Apoyos = Awaited<ReturnType<typeof apoyos>>;

/** The alta of each type with the state and the notes that are given, and how to read the state back. */
const TIPOS: {
  nombre: string;
  alta: (a: Apoyos, comun: { activo: boolean; notas?: string }) => AltaInput;
  leer: (tx: Tx, id: number) => Promise<{ estado: string; notas: string | null } | null>;
}[] = [
  {
    nombre: 'red',
    alta: (a, c) =>
      ({
        entidad: 'red',
        datos: { nombre: 'Red HU-44.1', forti: { id: a.forti.id }, ...c },
      }) as AltaInput,
    leer: (tx, id) => tx.red.findUnique({ where: { id }, select: { estado: true, notas: true } }),
  },
  {
    nombre: 'vlan',
    alta: (a, c) =>
      ({
        entidad: 'vlan',
        datos: { nombre: 'VLAN HU-44.1', forti: { id: a.forti.id }, redId: a.redId, ...c },
      }) as AltaInput,
    leer: (tx, id) => tx.vlan.findUnique({ where: { id }, select: { estado: true, notas: true } }),
  },
  {
    nombre: 'ip',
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
    alta: (_a, c) =>
      ({ entidad: 'host_fisico', datos: { nombre: 'host-hu441.test', ...c } }) as AltaInput,
    leer: (tx, id) =>
      tx.host_fisico.findUnique({ where: { id }, select: { estado: true, notas: true } }),
  },
  {
    nombre: 'servidor virtual',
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
    alta: (a, c) =>
      ({
        entidad: 'base_datos',
        datos: { nombre: 'BD HU-44.1', proyectoId: a.proyectoId, respaldos: [], ...c },
      }) as AltaInput,
    leer: (tx, id) =>
      tx.servicio.findUnique({ where: { id }, select: { estado: true, notas: true } }),
  },
];

const conServicio = <T>(fn: (service: AltaService, tx: Tx) => Promise<T>) =>
  inRollback(ADMIN, async (tx) => fn(new AltaService(transactionOver(tx)), tx));

describe.each(TIPOS)('the alta of $nombre', (tipo) => {
  it('«activo: false» creates it inactive, and the notes are kept as they were written', async () => {
    await conServicio(async (service, tx) => {
      const a = await apoyos(service, tx);
      const { id } = await service.crear(
        DBA,
        tipo.alta(a, { activo: false, notas: 'Se usa a veces.' }),
      );
      expect(await tipo.leer(tx, id)).toEqual({ estado: 'inactivo', notas: 'Se usa a veces.' });
    });
  });

  it('«activo: true» creates it active, and without notes they are left empty', async () => {
    await conServicio(async (service, tx) => {
      const a = await apoyos(service, tx);
      const { id } = await service.crear(DBA, tipo.alta(a, { activo: true }));
      expect(await tipo.leer(tx, id)).toEqual({ estado: 'activo', notas: null });
    });
  });

  it('the programador is refused by the database itself', async () => {
    await conServicio(async (service, tx) => {
      const a = await apoyos(service, tx);
      const error = await service.crear(actor('programador'), tipo.alta(a, { activo: true })).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect(error).toBeDefined();
      expect(databaseError(error).message).toMatch(/permission denied|no tienes|rol/i);
    });
  });
});
