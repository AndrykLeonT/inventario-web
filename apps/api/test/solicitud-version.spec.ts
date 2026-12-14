// Optimistic concurrency of the solicitud (HT-19): the version that the caller saw must still be the current
// one. Through SolicitudService, TransactionService and real roles; everything ends in ROLLBACK. The case of
// two transactions at the same time, which needs committed data, is in solicitud-version-concurrente.spec.ts.
import { afterAll, describe, expect, it } from 'vitest';
import { RegistroConflictError, RegistroNotFoundError } from '../src/prisma/database-error.js';
import { SolicitudService } from '../src/solicitudes/solicitud.service.js';
import { createSolicitudFixture, type SolicitudFixture } from './utils/solicitud-fixture.ts';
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
const programador = (usuarioId: number) => ({ rol: 'rol_programador', usuarioId }) as const;
const dba = (usuarioId: number) => ({ rol: 'rol_dba', usuarioId }) as const;

/** Prepares the fixture, gives a SolicitudService that works inside the same transaction, and runs `fn`. */
const withService = <T>(
  fn: (service: SolicitudService, f: SolicitudFixture, tx: Tx) => Promise<T>,
) =>
  inRollback(ADMIN, async (tx) => {
    const fixture = await createSolicitudFixture(tx);
    return fn(new SolicitudService(transactionOver(tx)), fixture, tx);
  });

/** What is saved, read as administrador. */
async function saved(tx: Tx, id: number) {
  await actAs(tx, 'rol_administrador', 1);
  return tx.solicitud.findUniqueOrThrow({
    where: { id },
    select: { version: true, responsable: true, estado: true },
  });
}

describe('SolicitudService.update: version control', () => {
  it('saves with the current version and returns the next one', async () => {
    await withService(async (service, f, tx) => {
      expect(f.s1.version).toBe(1);
      const first = await service.update(programador(f.p1), f.s1.id, 1, { responsable: 'Uno' });
      expect(first).toEqual({ id: f.s1.id, version: 2 });
      // the version it returned is the one for the next edition
      const second = await service.update(programador(f.p1), f.s1.id, first.version, {
        responsable: 'Dos',
      });
      expect(second).toEqual({ id: f.s1.id, version: 3 });
      expect(await saved(tx, f.s1.id)).toMatchObject({ version: 3, responsable: 'Dos' });
    });
  });

  it('rejects an old version, says so, and changes nothing', async () => {
    await withService(async (service, f, tx) => {
      await service.update(programador(f.p1), f.s1.id, 1, { responsable: 'Primero' });
      const error = await service
        .update(programador(f.p1), f.s1.id, 1, { responsable: 'Segundo' })
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(RegistroConflictError);
      expect(error).toMatchObject({
        kind: 'version_desactualizada',
        message: 'La solicitud cambió, recarga.',
      });
      expect(await saved(tx, f.s1.id)).toMatchObject({ version: 2, responsable: 'Primero' });
    });
  });

  it('rejects a version from the future', async () => {
    await withService(async (service, f, tx) => {
      await expect(
        service.update(programador(f.p1), f.s1.id, 5, { responsable: 'Nunca' }),
      ).rejects.toMatchObject({ kind: 'version_desactualizada' });
      expect(await saved(tx, f.s1.id)).toMatchObject({ version: 1, responsable: 'Responsable' });
    });
  });

  it('the programador and the administrador take turns: whoever has the old version is rejected', async () => {
    await withService(async (service, f, tx) => {
      // both opened version 1; the administrador saves first
      await service.update(ADMIN, f.s1.id, 1, { comentarios_adicionales: 'Del administrador' });
      await expect(
        service.update(programador(f.p1), f.s1.id, 1, { responsable: 'Del programador' }),
      ).rejects.toMatchObject({ kind: 'version_desactualizada' });
      expect(await saved(tx, f.s1.id)).toMatchObject({ version: 2, responsable: 'Responsable' });
    });
  });

  it('the administrador edits any solicitud', async () => {
    await withService(async (service, f) => {
      await expect(service.update(ADMIN, f.s2.id, 1, { responsable: 'Admin' })).resolves.toEqual({
        id: f.s2.id,
        version: 2,
      });
    });
  });

  it('is rejected (not found) for the programador on someone else’s solicitud', async () => {
    await withService(async (service, f, tx) => {
      const error = await service
        .update(programador(f.p1), f.s2.id, 1, { responsable: 'Ajena' })
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(RegistroNotFoundError);
      expect(await saved(tx, f.s2.id)).toMatchObject({ version: 1, responsable: 'Responsable' });
    });
  });

  it('is rejected, and not as a version problem, for a DBA who is not in charge', async () => {
    await withService(async (service, f, tx) => {
      // d1 sees the solicitud (the DBA reads all) but RLS only lets the one in charge modify it
      const error = await service
        .update(dba(f.d1), f.s1.id, 1, { responsable: 'Intruso' })
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(RegistroNotFoundError);
      expect(await saved(tx, f.s1.id)).toMatchObject({ version: 1, responsable: 'Responsable' });
    });
  });

  it('lets the DBA in charge edit, with the version the assignment left', async () => {
    await withService(async (service, f, tx) => {
      // The assignment is its own task (HU-27): here it is done directly to leave d1 in charge.
      const { version } = await tx.solicitud.update({
        where: { id: f.s1.id },
        data: { estado: 'asignado', asignado_a_id: f.d1 },
        select: { version: true },
      });
      expect(version).toBe(2);
      await expect(
        service.update(dba(f.d1), f.s1.id, version, { responsable: 'Del encargado' }),
      ).resolves.toEqual({ id: f.s1.id, version: 3 });
      // the programador still has version 1: for him it is a version problem
      await expect(
        service.update(programador(f.p1), f.s1.id, 1, { responsable: 'Viejo' }),
      ).rejects.toMatchObject({ kind: 'version_desactualizada' });
    });
  });

  it('after cancelling, the programador can no longer edit it, and it is not a version problem', async () => {
    await withService(async (service, f) => {
      const cancelled = await service.update(programador(f.p1), f.s1.id, 1, {
        estado: 'cancelado',
      });
      expect(cancelled.version).toBe(2);
      const error = await service
        .update(programador(f.p1), f.s1.id, cancelled.version, { responsable: 'Tarde' })
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(RegistroNotFoundError);
    });
  });

  it('does not hide what the database rejects (a transition that is not allowed)', async () => {
    await expectDatabaseRejection(
      withService((service, f) => service.update(ADMIN, f.s1.id, 1, { estado: 'en_curso' })),
      /Transición no permitida/,
    );
  });
});

describe('SolicitudService.update: input', () => {
  it('refuses what is not a general column of the solicitud, before touching the database', async () => {
    await withService(async (service, f) => {
      const context = programador(f.p1);
      for (const column of [
        'version',
        'folio',
        'notas',
        'asignado_a_id',
        'cerrada_en',
        'creado_por_id',
      ]) {
        await expect(
          service.update(context, f.s1.id, 1, { [column]: 1 } as never),
          column,
        ).rejects.toThrow(/cannot be edited this way/);
      }
    });
  });

  it('refuses an edition that changes nothing (it would not raise the version)', async () => {
    await withService(async (service, f) => {
      await expect(service.update(programador(f.p1), f.s1.id, 1, {})).rejects.toThrow(
        /at least one column/,
      );
      await expect(
        service.update(programador(f.p1), f.s1.id, 1, { responsable: undefined }),
      ).rejects.toThrow(/at least one column/);
    });
  });

  it('refuses an id or a version that is not a positive integer', async () => {
    await withService(async (service, f) => {
      const context = programador(f.p1);
      for (const version of [0, -1, 1.5, '1', null, undefined, Number.NaN]) {
        await expect(
          service.update(context, f.s1.id, version as never, { responsable: 'X' }),
          String(version),
        ).rejects.toThrow(/expectedVersion/);
      }
      await expect(service.update(context, 0, 1, { responsable: 'X' })).rejects.toThrow(/id must/);
    });
  });
});
