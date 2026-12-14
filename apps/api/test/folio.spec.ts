// Folio of the solicitud (HT-20, RF-SOL-13): consecutive per year, never repeated, never lost, never changed.
// The database assigns it (siguiente_folio() is the DEFAULT of solicitud.folio, db/01); what is proved here,
// with REAL concurrent transactions, is what db/05 cannot prove in a single session: that two altas at the
// same time are serialized on the counter, that a transaction that does not commit does not burn its number,
// and that the folio stays the same through the life of the solicitud. The data is committed
// (utils/committed.ts) and removed at the end, with the counter where it was.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SolicitudService } from '../src/solicitudes/solicitud.service.js';
import {
  beginCommitted,
  removeCommitted,
  trackCommitted,
  waitUntilBlocked,
} from './utils/committed.ts';
import { createSolicitud, createUsuario } from './utils/solicitud-fixture.ts';
import { closeDatabase, database, expectDatabaseRejection } from './utils/transaction.ts';

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;
const service = new SolicitudService(database);
const FOLIO = /^SOL-(\d{4})-(\d{4})$/;

/** Eight programadores, so that several can create a solicitud at the same time. */
let programadores: number[];

beforeAll(async () => {
  await beginCommitted();
  const suffix = `_${Math.random().toString(36).slice(2, 8)}`;
  programadores = await database.run(ADMIN, async (tx) => {
    const ids: number[] = [];
    for (let i = 1; i <= 8; i++)
      ids.push(await createUsuario(tx, `folio_${i}${suffix}`, 'programador'));
    return ids;
  });
  trackCommitted({ usuarioIds: programadores });
});

afterAll(async () => {
  await removeCommitted().finally(closeDatabase);
});

const as = (programador: number) => ({ rol: 'rol_programador', usuarioId: programador }) as const;

/** A complete alta (solicitud and tarjeta) in its own transaction. Returns what the programador sees. */
async function alta(programador: number, oficio: string) {
  const { solicitud, tarjetaId } = await database.run(as(programador), (tx) =>
    createSolicitud(tx, oficio),
  );
  trackCommitted({ solicitudIds: [solicitud.id], tarjetaIds: [tarjetaId!] });
  return solicitud;
}

/** The consecutive number of a folio: `SOL-2026-0007` → 7. */
function numero(folio: string): number {
  const match = FOLIO.exec(folio);
  if (!match) throw new Error(`Folio with a wrong format: ${folio}`);
  return Number(match[2]);
}

/** A promise that is resolved from outside, to make one transaction wait for the test. */
function gate() {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
}

describe('folio of the solicitud', () => {
  it('eight altas at the same time get eight different, consecutive folios', async () => {
    const solicitudes = await Promise.all(
      programadores.map((programador, i) => alta(programador, `FOLIO-A${i}`)),
    );
    const folios = solicitudes.map((s) => s.folio);

    expect(folios.every((folio) => FOLIO.test(folio))).toBe(true);
    expect(new Set(folios).size).toBe(8);
    const numeros = folios.map(numero).sort((a, b) => a - b);
    expect(numeros.at(-1)! - numeros[0]).toBe(7); // no number skipped, none repeated
    // all of the same year (the year of the database, America/Mazatlan)
    expect(new Set(folios.map((folio) => FOLIO.exec(folio)![1])).size).toBe(1);
  });

  it('a second alta waits for the first one and gets the next number once it commits', async () => {
    const holding = gate();
    const tookFolio = gate();
    // The first alta takes its folio and keeps the transaction open: the counter row stays locked.
    const first = database.run(as(programadores[0]), async (tx) => {
      const created = await createSolicitud(tx, 'FOLIO-B1');
      tookFolio.open();
      await holding.promise;
      return created;
    });
    first.catch(() => tookFolio.open()); // if it fails early, do not wait for it forever
    let second: Promise<Awaited<ReturnType<typeof alta>>> | undefined;
    try {
      await tookFolio.promise;
      second = alta(programadores[1], 'FOLIO-B2');
      second.catch(() => undefined);
      await waitUntilBlocked(); // proof that the second one is waiting on the counter and not just slow
      holding.open();

      const created = await first;
      trackCommitted({ solicitudIds: [created.solicitud.id], tarjetaIds: [created.tarjetaId!] });
      expect(numero((await second).folio)).toBe(numero(created.solicitud.folio) + 1);
    } finally {
      holding.open(); // never leave the transaction open if an assertion failed
      await first.catch(() => undefined);
      await second?.catch(() => undefined);
    }
  });

  it('an alta that does not commit does not burn its number: the next one takes it', async () => {
    const holding = gate();
    const tookFolio = gate();
    let lost = '';
    class Abandoned extends Error {}
    // The first alta takes a folio and is abandoned (rollback), as when saving fails halfway.
    const first = database.run(as(programadores[2]), async (tx) => {
      lost = (await createSolicitud(tx, 'FOLIO-C1')).solicitud.folio;
      tookFolio.open();
      await holding.promise;
      throw new Abandoned();
    });
    const abandoned = first.then(
      () => 'committed',
      (error: unknown) => (error instanceof Abandoned ? 'abandoned' : error),
    );
    first.catch(() => tookFolio.open());
    let second: Promise<Awaited<ReturnType<typeof alta>>> | undefined;
    try {
      await tookFolio.promise;
      second = alta(programadores[3], 'FOLIO-C2');
      second.catch(() => undefined);
      await waitUntilBlocked();
      holding.open();

      expect(await abandoned).toBe('abandoned');
      expect((await second).folio).toBe(lost); // the same number: nothing was lost
    } finally {
      holding.open();
      await abandoned;
      await second?.catch(() => undefined);
    }
  });

  it('an alta rejected when it commits (no tarjeta) leaves no gap either', async () => {
    const before = await alta(programadores[4], 'FOLIO-D1');
    // The database demands a tarjeta when the transaction commits, after the folio was taken.
    await expectDatabaseRejection(
      database.run(as(programadores[4]), (tx) =>
        createSolicitud(tx, 'FOLIO-D2', { conTarjeta: false }),
      ),
      /debe incluir al menos un servicio solicitado/,
    );
    const after = await alta(programadores[4], 'FOLIO-D3');
    expect(numero(after.folio)).toBe(numero(before.folio) + 1);
  });

  it('keeps the same folio when the solicitud is edited and cancelled', async () => {
    const programador = as(programadores[5]);
    const created = await alta(programadores[5], 'FOLIO-E1');
    const edited = await service.update(programador, created.id, created.version, {
      responsable: 'Otro responsable',
    });
    await service.update(programador, created.id, edited.version, { estado: 'cancelado' });

    const row = await database.run(ADMIN, (tx) =>
      tx.solicitud.findUniqueOrThrow({
        where: { id: created.id },
        select: { folio: true, estado: true, version: true },
      }),
    );
    expect(row).toEqual({ folio: created.folio, estado: 'cancelado', version: 3 });
  });
});
