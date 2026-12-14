// Optimistic concurrency of the solicitud with REAL concurrent transactions (HT-19, RNF-DAT-06).
// solicitud-version.spec.ts proves the logic one edition after another inside a rollback; this file proves
// what only PostgreSQL guarantees: two connections that save the same version at the same time, with the
// second one blocked behind the row lock of the first. The data is committed (utils/committed.ts) and is
// removed at the end.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RegistroConflictError } from '../src/prisma/database-error.js';
import { SolicitudService } from '../src/solicitudes/solicitud.service.js';
import { createCommittedFixture, removeCommitted, waitUntilBlocked } from './utils/committed.ts';
import type { SolicitudFixture } from './utils/solicitud-fixture.ts';
import { closeDatabase, database } from './utils/transaction.ts';

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;
const service = new SolicitudService(database);

let f: SolicitudFixture;

beforeAll(async () => {
  f = await createCommittedFixture();
});

afterAll(async () => {
  await removeCommitted().finally(closeDatabase);
});

const read = (id: number) =>
  database.run(ADMIN, (tx) =>
    tx.solicitud.findUniqueOrThrow({
      where: { id },
      select: { version: true, responsable: true },
    }),
  );

describe('SolicitudService.update with concurrent transactions', () => {
  it('the second editor, blocked behind the first, is rejected when the first commits', async () => {
    const programador = { rol: 'rol_programador', usuarioId: f.p1 } as const;
    const id = f.s1.id;

    let firstHasUpdated!: () => void;
    const updated = new Promise<void>((resolve) => (firstHasUpdated = resolve));
    let commit!: () => void;
    const gate = new Promise<void>((resolve) => (commit = resolve));

    // The programador saves version 1 and keeps the transaction open (the row stays locked).
    const first = database.run(programador, async (tx) => {
      const result = await service.updateInTransaction(tx, id, 1, { responsable: 'Primero' });
      firstHasUpdated();
      await gate;
      return result;
    });
    // If the first one fails before updating, do not wait forever for the signal.
    first.catch(() => firstHasUpdated());

    try {
      await updated;
      // The administrador saves the same version 1: its UPDATE waits for the lock.
      const second = service.update(ADMIN, id, 1, { responsable: 'Segundo' }).then(
        (value) => ({ value }),
        (error: unknown) => ({ error }),
      );
      await waitUntilBlocked(); // proof that it is waiting and not just slow
      commit();

      expect(await first).toEqual({ id, version: 2 });
      const outcome = await second;
      expect(outcome).not.toHaveProperty('value');
      expect((outcome as { error: unknown }).error).toBeInstanceOf(RegistroConflictError);
      expect((outcome as { error: RegistroConflictError }).error.kind).toBe(
        'version_desactualizada',
      );
    } finally {
      commit(); // never leave the transaction open if an assertion failed
      await first.catch(() => undefined);
    }

    // Only the first edition is saved; the second one did not overwrite it.
    expect(await read(id)).toEqual({ version: 2, responsable: 'Primero' });
  });

  it('with five editors at once on the same version, exactly one wins', async () => {
    const id = f.s2.id;
    const editors = Array.from({ length: 5 }, (_, i) => `Editor ${i + 1}`);

    const outcomes = await Promise.allSettled(
      editors.map((responsable) => service.update(ADMIN, id, 1, { responsable })),
    );

    const winners = outcomes.flatMap((o, i) => (o.status === 'fulfilled' ? [i] : []));
    expect(winners).toHaveLength(1);
    for (const outcome of outcomes) {
      if (outcome.status === 'rejected') {
        expect(outcome.reason).toBeInstanceOf(RegistroConflictError);
        expect((outcome.reason as RegistroConflictError).kind).toBe('version_desactualizada');
      }
    }
    // The version went up once, and what is saved is exactly what the winner wrote.
    expect(await read(id)).toEqual({ version: 2, responsable: editors[winners[0]] });
  });

  it('editors who each saw the version they hold all succeed, one after another', async () => {
    const id = f.s2.id;
    let { version } = await read(id);
    for (const responsable of ['Uno', 'Dos', 'Tres']) {
      const saved = await service.update(ADMIN, id, version, { responsable });
      expect(saved.version).toBe(version + 1);
      version = saved.version;
    }
    expect(await read(id)).toEqual({ version, responsable: 'Tres' });
  });
});
