// The alta of a servidor virtual (HU-10, D-124) with the real database and its real roles. Every test builds its data
// inside a transaction that ends in ROLLBACK and asks AltaService over it. A statement that the database rejects aborts
// the transaction, so the test that provokes one ends with it.
import { afterAll, describe, expect, it } from 'vitest';
import type { AltaServidorInput } from '@inventario/shared';
import type { SessionUser } from '../src/auth/session.service.js';
import { FieldsException } from '../src/errors/fields.exception.js';
import { AltaService } from '../src/inventario/alta/alta.service.js';
import { consultaSugerencias, FUENTES } from '../src/sugerencias/fuentes.js';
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

const servidor = (hostFisicoId: number, extra: Partial<AltaServidorInput> = {}) => ({
  entidad: 'servidor_virtual' as const,
  datos: {
    nombre: 'vm-hu10-01',
    hostFisicoId,
    migrarNube: false,
    convertirContenedor: false,
    activo: true,
    ...extra,
  } as AltaServidorInput,
});

/** A host, and one IP of each type: servidor virtual, host físico and usuario. */
async function base(service: AltaService, tx: Tx) {
  await actAs(tx, 'rol_administrador', 1);
  const forti = await tx.forti.create({ data: { nombre: 'Forti HU-10' } });
  const { id: redId } = await service.crear(DBA, {
    entidad: 'red',
    datos: { nombre: 'Red HU-10', forti: { id: forti.id }, activo: true },
  });
  const { id: vlanId } = await service.crear(DBA, {
    entidad: 'vlan',
    datos: { nombre: 'VLAN HU-10', forti: { id: forti.id }, redId, activo: true },
  });
  const tipo = async (nombre: string) =>
    (await tx.tipo_asignacion_ip.findFirst({ where: { nombre } })) ??
    (await tx.tipo_asignacion_ip.create({ data: { nombre } }));
  const [tipoVm, tipoHost, tipoUsuario] = [
    await tipo('Servidor virtual'),
    await tipo('Host físico'),
    await tipo('Usuario'),
  ];
  const ip = (direccion: string, tipoId: number) =>
    service
      .crear(DBA, {
        entidad: 'ip',
        datos: { direccion, vlanId, tipoAsignacion: { id: tipoId }, activo: true },
      })
      .then((r) => r.id);
  const { id: hostId } = await service.crear(DBA, {
    entidad: 'host_fisico',
    datos: { nombre: 'host-hu10.test', activo: true },
  });
  return {
    hostId,
    ipVm: await ip('10.10.1.10', tipoVm.id),
    ipVm2: await ip('10.10.1.11', tipoVm.id),
    ipHost: await ip('10.10.1.20', tipoHost.id),
    ipUsuario: await ip('10.10.1.30', tipoUsuario.id),
  };
}

const historial = (tx: Tx, tabla: string, registroId: number) =>
  tx.$queryRaw<{ accion: string; cambio_id: string; usuario_id: number }[]>`
    SELECT accion::text AS accion, cambio_id::text AS cambio_id, usuario_id
      FROM historial_cambios WHERE tabla = ${tabla} AND registro_id = ${registroId} ORDER BY id`;

/** The addresses that the form of a virtual server offers for what is typed. */
const sugeridas = (tx: Tx, texto = '') =>
  tx
    .$queryRaw<{ valor: string }[]>(
      consultaSugerencias(FUENTES.ip_para_servidor_virtual, texto, 20),
    )
    .then((rows) => rows.map((r) => r.valor));

describe('a virtual server', () => {
  it('is created with everything, and the history says who made it', async () => {
    await conServicio(async (service, tx) => {
      const { hostId, ipVm } = await base(service, tx);
      const so = await tx.sistema_operativo.create({ data: { nombre: 'SO HU-10' } });
      const { id } = await service.crear(
        DBA,
        servidor(hostId, {
          cpu: 8,
          memoriaGb: 16.5,
          numDiscos: 2,
          espacioDiscoGb: 500.25,
          sistemaOperativo: { id: so.id },
          versionDocker: { nombre: '20.10.18' },
          versionCompose: { nombre: '2.11.0' },
          ipId: ipVm,
          migrarNube: true,
          convertirContenedor: true,
          notas: 'Revisar',
        }),
      );
      const creado = await tx.servidor_virtual.findUniqueOrThrow({ where: { id } });
      expect(creado).toMatchObject({
        nombre: 'vm-hu10-01',
        cpu: 8,
        num_discos: 2,
        sistema_operativo_id: so.id,
        host_fisico_id: hostId,
        ip_id: ipVm,
        migrar_nube: true,
        convertir_contenedor: true,
        estado: 'activo',
        notas: 'Revisar',
        eliminado_en: null,
        creado_por_id: 1,
      });
      expect(Number(creado.memoria_gb)).toBe(16.5);
      expect(Number(creado.espacio_disco_gb)).toBe(500.25);
      expect(creado.version_docker_id).not.toBeNull();
      expect(await historial(tx, 'servidor_virtual', id)).toEqual([
        expect.objectContaining({ accion: 'crear', usuario_id: 1 }),
      ]);
    });
  });

  it('is created with only the name and the host: the rest stays empty and the flags are No', async () => {
    await conServicio(async (service, tx) => {
      const { hostId } = await base(service, tx);
      const { id } = await service.crear(DBA, servidor(hostId, { activo: false }));
      expect(await tx.servidor_virtual.findUniqueOrThrow({ where: { id } })).toMatchObject({
        estado: 'inactivo',
        cpu: null,
        memoria_gb: null,
        num_discos: null,
        espacio_disco_gb: null,
        sistema_operativo_id: null,
        version_docker_id: null,
        version_compose_id: null,
        ip_id: null,
        migrar_nube: false,
        convertir_contenedor: false,
        notas: null,
      });
    });
  });

  it('the administrador can too', async () => {
    await conServicio(async (service, tx) => {
      const { hostId } = await base(service, tx);
      expect((await service.crear(actor('administrador'), servidor(hostId))).id).toBeGreaterThan(0);
    });
  });

  it('appears in the detail of its host', async () => {
    await conServicio(async (service, tx) => {
      const { hostId } = await base(service, tx);
      const { id } = await service.crear(DBA, servidor(hostId));
      const delHost = await tx.servidor_virtual.findMany({
        where: { host_fisico_id: hostId, eliminado_en: null },
        select: { id: true },
      });
      expect(delHost).toEqual([{ id }]);
    });
  });
});

describe('the values of the catalogs', () => {
  it('one that is typed and does not exist is added in the same save, once', async () => {
    await conServicio(async (service, tx) => {
      const { hostId } = await base(service, tx);
      const { id } = await service.crear(
        DBA,
        servidor(hostId, {
          sistemaOperativo: { nombre: 'Ubuntu 26.04 HU-10' },
          versionDocker: { nombre: '99.0.1' },
          versionCompose: { nombre: '9.9.9' },
        }),
      );
      const creado = await tx.servidor_virtual.findUniqueOrThrow({ where: { id } });
      const so = await tx.sistema_operativo.findUniqueOrThrow({
        where: { id: creado.sistema_operativo_id! },
      });
      expect(so).toMatchObject({ nombre: 'Ubuntu 26.04 HU-10', activo: true });
      const cambio = (await historial(tx, 'servidor_virtual', id))[0]!.cambio_id;
      expect((await historial(tx, 'sistema_operativo', so.id))[0]!.cambio_id).toBe(cambio);
      expect(creado.version_docker_id).not.toBeNull();
      expect(creado.version_compose_id).not.toBeNull();
    });
  });

  it('a name that already exists, with other capitals, accents or spaces, uses that one', async () => {
    await conServicio(async (service, tx) => {
      const { hostId } = await base(service, tx);
      const so = await tx.sistema_operativo.create({ data: { nombre: 'Sistema Ñandú HU-10' } });
      const antes = await tx.sistema_operativo.count();
      const { id } = await service.crear(
        DBA,
        servidor(hostId, { sistemaOperativo: { nombre: ' sistema  ñandu hu-10 ' } }),
      );
      expect(
        (await tx.servidor_virtual.findUniqueOrThrow({ where: { id } })).sistema_operativo_id,
      ).toBe(so.id);
      expect(await tx.sistema_operativo.count()).toBe(antes);
    });
  });

  it('one that is inactive is not used, by id or by name, and says which field', async () => {
    await conServicio(async (service, tx) => {
      const { hostId } = await base(service, tx);
      const apagado = await tx.version_docker.create({
        data: { nombre: 'Apagada HU-10', activo: false },
      });
      for (const versionDocker of [{ id: apagado.id }, { nombre: 'apagada hu-10' }]) {
        const { status, fields } = await refused(
          service.crear(DBA, servidor(hostId, { versionDocker })),
        );
        expect(status).toBe(400);
        expect(fields).toEqual({ versionDocker: 'Esa versión de Docker está desactivada.' });
      }
    });
  });

  it('an id that does not exist is refused', async () => {
    await conServicio(async (service, tx) => {
      const { hostId } = await base(service, tx);
      const { fields } = await refused(
        service.crear(DBA, servidor(hostId, { sistemaOperativo: { id: 2_000_000_000 } })),
      );
      expect(fields).toEqual({ sistemaOperativo: 'Elige un sistema operativo de la lista.' });
    });
  });
});

describe('the name and the host', () => {
  it('a name already taken is a 409 under «nombre», even with other capitals, accents or spaces', async () => {
    await conServicio(async (service, tx) => {
      const { hostId } = await base(service, tx);
      await service.crear(DBA, servidor(hostId, { nombre: 'VM Ñandú' }));
      const { status, code, fields } = await refused(
        service.crear(DBA, servidor(hostId, { nombre: ' vm  ñandu ' })),
      );
      expect(status).toBe(409);
      expect(code).toBe('nombre_duplicado');
      expect(fields).toEqual({ nombre: 'Ya existe un servidor virtual vigente con ese nombre.' });
    });
  });

  it('the name of one that was eliminated is free again', async () => {
    await conServicio(async (service, tx) => {
      const { hostId } = await base(service, tx);
      const { id } = await service.crear(DBA, servidor(hostId));
      await tx.servidor_virtual.update({ where: { id }, data: { eliminado_en: new Date() } });
      expect((await service.crear(DBA, servidor(hostId))).id).not.toBe(id);
    });
  });

  it('a host that does not exist, or that was eliminated, is refused under «hostFisicoId»', async () => {
    await conServicio(async (service, tx) => {
      const { hostId } = await base(service, tx);
      const { status, fields } = await refused(service.crear(DBA, servidor(2_000_000_000)));
      expect(status).toBe(400);
      expect(fields).toEqual({ hostFisicoId: 'Elige un host físico que exista.' });
      await tx.host_fisico.update({ where: { id: hostId }, data: { eliminado_en: new Date() } });
      const otra = await refused(service.crear(DBA, servidor(hostId)));
      expect(otra.fields).toEqual({ hostFisicoId: 'Elige un host físico que exista.' });
    });
  });

  it('a host that has virtual servers cannot be eliminated', async () => {
    await conServicio(async (service, tx) => {
      const { hostId } = await base(service, tx);
      await service.crear(DBA, servidor(hostId));
      const error = await tx.host_fisico
        .update({ where: { id: hostId }, data: { eliminado_en: new Date() } })
        .then(
          () => undefined,
          (e: unknown) => e,
        );
      expect(databaseError(error).message).toMatch(/servidores virtuales vigentes/);
    });
  });
});

describe('the IP', () => {
  it('one that does not exist, or that was eliminated, is refused under «ipId»', async () => {
    await conServicio(async (service, tx) => {
      const { hostId, ipVm } = await base(service, tx);
      expect(
        (await refused(service.crear(DBA, servidor(hostId, { ipId: 2_000_000_000 })))).fields,
      ).toEqual({ ipId: 'Elige una IP que exista.' });
      await tx.ip.update({ where: { id: ipVm }, data: { eliminado_en: new Date() } });
      expect((await refused(service.crear(DBA, servidor(hostId, { ipId: ipVm })))).fields).toEqual({
        ipId: 'Elige una IP que exista.',
      });
    });
  });

  it('one of another type, even «Host físico», is refused', async () => {
    await conServicio(async (service, tx) => {
      const { hostId, ipHost, ipUsuario } = await base(service, tx);
      for (const ipId of [ipHost, ipUsuario]) {
        const { status, fields } = await refused(service.crear(DBA, servidor(hostId, { ipId })));
        expect(status).toBe(400);
        expect(fields).toEqual({ ipId: 'Esa IP no es de tipo servidor virtual.' });
      }
    });
  });

  it('one that another virtual server has is a 409 under «ipId»', async () => {
    await conServicio(async (service, tx) => {
      const { hostId, ipVm } = await base(service, tx);
      await service.crear(DBA, servidor(hostId, { ipId: ipVm }));
      const { status, code, fields } = await refused(
        service.crear(DBA, servidor(hostId, { nombre: 'vm-hu10-02', ipId: ipVm })),
      );
      expect(status).toBe(409);
      expect(code).toBe('nombre_duplicado');
      expect(fields).toEqual({ ipId: 'Esa IP ya está asignada a otro servidor virtual.' });
    });
  });

  it('one that a host has is a 409 under «ipId» (the database allows the type, not the sharing)', async () => {
    await conServicio(async (service, tx) => {
      const { hostId, ipVm } = await base(service, tx);
      await tx.host_fisico.update({ where: { id: hostId }, data: { ip_id: ipVm } });
      const { status, fields } = await refused(
        service.crear(DBA, servidor(hostId, { ipId: ipVm })),
      );
      expect(status).toBe(409);
      expect(fields).toEqual({ ipId: 'Esa IP ya está asignada a un host físico.' });
    });
  });

  it('is free again when the virtual server is eliminated, and another one can take it', async () => {
    await conServicio(async (service, tx) => {
      const { hostId, ipVm } = await base(service, tx);
      const { id } = await service.crear(DBA, servidor(hostId, { ipId: ipVm }));
      expect(await sugeridas(tx, '10.10.1.10')).toEqual([]);
      await tx.servidor_virtual.update({ where: { id }, data: { eliminado_en: new Date() } });
      expect((await tx.servidor_virtual.findUniqueOrThrow({ where: { id } })).ip_id).toBeNull();
      expect(await sugeridas(tx, '10.10.1.10')).toEqual(['10.10.1.10']);
      const otro = await service.crear(DBA, servidor(hostId, { nombre: 'vm-hu10-02', ipId: ipVm }));
      expect((await tx.servidor_virtual.findUniqueOrThrow({ where: { id: otro.id } })).ip_id).toBe(
        ipVm,
      );
    });
  });
});

describe('the IP that the form offers', () => {
  it('only free ones of the type servidor virtual, found by what was typed', async () => {
    await conServicio(async (service, tx) => {
      const { hostId, ipVm } = await base(service, tx);
      expect(await sugeridas(tx, '10.10.1')).toEqual(['10.10.1.10', '10.10.1.11']);
      await service.crear(DBA, servidor(hostId, { ipId: ipVm }));
      expect(await sugeridas(tx, '10.10.1')).toEqual(['10.10.1.11']);
    });
  });

  it('a host and a virtual server do not offer each other’s IP', async () => {
    await conServicio(async (service, tx) => {
      await base(service, tx);
      const deHost = await tx.$queryRaw<{ valor: string }[]>(
        consultaSugerencias(FUENTES.ip_para_host, '10.10.1', 20),
      );
      expect(deHost.map((r) => r.valor)).toEqual(['10.10.1.20']);
      expect(await sugeridas(tx, '10.10.1.20')).toEqual([]);
    });
  });
});

describe('who can create', () => {
  it('the programador is refused by the database itself: it has no write on the inventory', async () => {
    await conServicio(async (service, tx) => {
      const { hostId } = await base(service, tx);
      const error = await service.crear(actor('programador'), servidor(hostId)).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect(error).toBeDefined();
      expect(databaseError(error).message).toMatch(/permission denied/i);
    });
  });
});
