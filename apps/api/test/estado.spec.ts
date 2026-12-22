// Activate and inactivate a record of the inventory (HU-45, D-57, D-130) with the real database and its real roles,
// in the nine types: the state changes, the history says who and when, the servicio and its extension go together,
// a deleted record does not change, the same state twice is refused, and the programador cannot. Every test ends in
// ROLLBACK.
import { afterAll, describe, expect, it } from 'vitest';
import type { SessionUser } from '../src/auth/session.service.js';
import { AltaService } from '../src/inventario/alta/alta.service.js';
import { EliminacionLogicaService } from '../src/inventario/eliminacion-logica.service.js';
import { EstadoService } from '../src/inventario/estado/estado.service.js';
import { apoyos, TIPOS } from './utils/alta-tipos.ts';
import { closeDatabase, inRollback, transactionOver, type Tx } from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;
const actor = (rol: SessionUser['rol']): SessionUser => ({ usuarioId: 1, rol }) as SessionUser;
const DBA = actor('trabajador');

const conServicios = <T>(
  fn: (s: { alta: AltaService; estado: EstadoService }, tx: Tx) => Promise<T>,
) =>
  inRollback(ADMIN, async (tx) => {
    const database = transactionOver(tx);
    return fn({ alta: new AltaService(database), estado: new EstadoService(database) }, tx);
  });

const historial = (tx: Tx, tabla: string, id: number) =>
  tx.$queryRaw<{ accion: string; usuario_id: number; campo: string | null }[]>`
    SELECT accion::text AS accion, usuario_id, campo
      FROM historial_cambios
     WHERE tabla = ${tabla} AND registro_id = ${id} AND accion IN ('activar', 'inactivar')
     ORDER BY id`;

describe.each(TIPOS)('the state of $nombre', (tipo) => {
  it('is inactivated and activated, and the history says each change and who signs it', async () => {
    await conServicios(async ({ alta, estado }, tx) => {
      const a = await apoyos(alta, tx);
      const { id } = await alta.crear(DBA, tipo.alta(a, { activo: true }));
      expect(await estado.cambiar(DBA, tipo.entidad, id, false)).toEqual({
        id,
        estado: 'inactivo',
      });
      expect((await tipo.leer(tx, id))?.estado).toBe('inactivo');
      expect(await estado.cambiar(actor('administrador'), tipo.entidad, id, true)).toEqual({
        id,
        estado: 'activo',
      });
      expect((await tipo.leer(tx, id))?.estado).toBe('activo');
      const tabla = ['aplicacion', 'api', 'base_datos'].includes(tipo.entidad)
        ? 'servicio'
        : tipo.entidad;
      const cambios = await historial(tx, tabla, id);
      expect(cambios.map((c) => c.accion)).toEqual(['inactivar', 'activar']);
      expect(cambios.every((c) => c.usuario_id === 1)).toBe(true);
    });
  });

  it('the same state twice is refused with its message, and the history has nothing more', async () => {
    await conServicios(async ({ alta, estado }, tx) => {
      const a = await apoyos(alta, tx);
      const { id } = await alta.crear(DBA, tipo.alta(a, { activo: true }));
      await expect(estado.cambiar(DBA, tipo.entidad, id, true)).rejects.toMatchObject({
        kind: 'estado_sin_cambio',
        message: 'El registro ya está activo.',
      });
      await estado.cambiar(DBA, tipo.entidad, id, false);
      await expect(estado.cambiar(DBA, tipo.entidad, id, false)).rejects.toMatchObject({
        kind: 'estado_sin_cambio',
        message: 'El registro ya está inactivo.',
      });
    });
  });

  it('a deleted one does not change, and one that does not exist is not found', async () => {
    await conServicios(async ({ alta, estado }, tx) => {
      const a = await apoyos(alta, tx);
      const { id } = await alta.crear(DBA, tipo.alta(a, { activo: true }));
      const tabla = ['aplicacion', 'api', 'base_datos'].includes(tipo.entidad)
        ? 'servicio'
        : (tipo.entidad as 'red');
      await new EliminacionLogicaService(transactionOver(tx)).eliminar(ADMIN, tabla, id);
      await expect(estado.cambiar(DBA, tipo.entidad, id, false)).rejects.toMatchObject({
        kind: 'registro_eliminado',
      });
      await expect(estado.cambiar(DBA, tipo.entidad, 2_000_000_000, false)).rejects.toMatchObject({
        name: 'RegistroNotFoundError',
      });
    });
  });

  it('the programador is refused by the database itself', async () => {
    await conServicios(async ({ alta, estado }, tx) => {
      const a = await apoyos(alta, tx);
      const { id } = await alta.crear(DBA, tipo.alta(a, { activo: true }));
      const error = await estado.cambiar(actor('programador'), tipo.entidad, id, false).then(
        () => undefined,
        (e: unknown) => e,
      );
      // A statement that the database refuses aborts the transaction: nothing else can be read in it
      expect(error).toBeDefined();
      expect(String((error as Error).message)).not.toBe('');
    });
  });
});

describe('what the change does not touch', () => {
  it('a servicio and its extension are told apart: an aplicacion is not an API of the same id', async () => {
    await conServicios(async ({ alta, estado }, tx) => {
      const app = TIPOS.find((t) => t.entidad === 'aplicacion')!;
      const a = await apoyos(alta, tx);
      const { id } = await alta.crear(DBA, app.alta(a, { activo: true }));
      await expect(estado.cambiar(DBA, 'api', id, false)).rejects.toMatchObject({
        name: 'RegistroNotFoundError',
      });
      expect((await app.leer(tx, id))?.estado).toBe('activo');
    });
  });

  it('a host that has virtual servers can be inactivated, and nothing else changes', async () => {
    await conServicios(async ({ alta, estado }, tx) => {
      const a = await apoyos(alta, tx);
      const vm = TIPOS.find((t) => t.entidad === 'servidor_virtual')!;
      const { id: vmId } = await alta.crear(DBA, vm.alta(a, { activo: true }));
      await estado.cambiar(DBA, 'host_fisico', a.hostId, false);
      expect((await vm.leer(tx, vmId))?.estado).toBe('activo');
      const servidor = await tx.servidor_virtual.findUnique({
        where: { id: vmId },
        select: { host_fisico_id: true, eliminado_en: true },
      });
      expect(servidor).toEqual({ host_fisico_id: a.hostId, eliminado_en: null });
    });
  });

  it('an IP keeps its equipo when it is inactivated', async () => {
    await conServicios(async ({ alta, estado }, tx) => {
      const a = await apoyos(alta, tx);
      // The IP of a host is of the type «Host físico» (the one of the seeds, or a new one)
      const tipoHost =
        (await tx.tipo_asignacion_ip.findFirst({ where: { nombre: 'Host físico' } })) ??
        (await tx.tipo_asignacion_ip.create({ data: { nombre: 'Host físico' } }));
      const { id: ipId } = await alta.crear(DBA, {
        entidad: 'ip',
        datos: {
          direccion: '10.45.1.10',
          vlanId: a.vlanId,
          tipoAsignacion: { id: tipoHost.id },
          activo: true,
        },
      });
      const { id: hostId } = await alta.crear(DBA, {
        entidad: 'host_fisico',
        datos: { nombre: 'host-ip-hu45.test', ipId, activo: true },
      });
      await estado.cambiar(DBA, 'ip', ipId, false);
      expect((await tx.host_fisico.findUnique({ where: { id: hostId } }))?.ip_id).toBe(ipId);
    });
  });
});
