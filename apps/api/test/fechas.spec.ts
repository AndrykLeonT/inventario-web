// The date utilities of packages/shared against the real database (HT-23, D-90, D-92). The unit tests of the
// package prove the limits of the day with a fixed clock; here it is proved that the TypeScript answer and the
// database answer are the same one: a calendar that offers a day that the trigger then rejects would be a bug.
import {
  TIME_ZONE,
  dateOnlyToDate,
  dateToDateOnly,
  isValidVencimiento,
  todayLocal,
  tomorrowLocal,
} from '@inventario/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { createSolicitudFixture } from './utils/solicitud-fixture.ts';
import {
  actAs,
  closeDatabase,
  database,
  expectDatabaseRejection,
  inRollback,
} from './utils/transaction.ts';

afterAll(closeDatabase);

const ADMIN = { rol: 'rol_administrador', usuarioId: 1 } as const;

describe('time zone of the database', () => {
  it('is the one of the shared utilities', async () => {
    const [row] = await database.run(
      ADMIN,
      (tx) => tx.$queryRaw<{ zone: string }[]>`SELECT current_setting('TimeZone') AS zone`,
    );
    expect(row.zone).toBe(TIME_ZONE);
  });

  it('hoy_local() is todayLocal()', async () => {
    const before = todayLocal();
    const [row] = await database.run(
      ADMIN,
      (tx) => tx.$queryRaw<{ hoy: string }[]>`SELECT hoy_local()::text AS hoy`,
    );
    const after = todayLocal(); // the day could change between the two reads: any of the two is right
    expect([before, after]).toContain(row.hoy);
  });

  it('gives the same day as todayLocal() at the limits of the day and of the year', async () => {
    const instants = [
      '2026-12-14T06:59:59Z',
      '2026-12-14T07:00:00Z',
      '2026-12-15T03:00:00Z', // 8 p.m. local: already the next day in UTC
      '2026-12-31T23:59:59Z',
      '2027-01-01T06:59:59Z',
      '2027-01-01T07:00:00Z',
      '2028-02-29T06:59:59Z',
      '2028-02-29T07:00:00Z',
    ];
    const rows = await database.run(
      ADMIN,
      (tx) =>
        tx.$queryRaw<{ iso: string; dia: string; anio: number }[]>`
          SELECT t.iso,
                 (t.iso::timestamptz AT TIME ZONE 'America/Mazatlan')::date::text AS dia,
                 extract(year FROM (t.iso::timestamptz AT TIME ZONE 'America/Mazatlan'))::int AS anio
            FROM unnest(${instants}::text[]) AS t(iso)`,
    );
    expect(rows).toHaveLength(instants.length);
    for (const row of rows) {
      expect(row.dia, row.iso).toBe(todayLocal(new Date(row.iso)));
      // the same year that siguiente_folio() puts in the folio (db/01)
      expect(row.anio, row.iso).toBe(Number(todayLocal(new Date(row.iso)).slice(0, 4)));
    }
  });
});

describe('fecha_vencimiento: the trigger and isValidVencimiento agree', () => {
  /** Edits the vencimiento of the tarjeta of p1 as p1, through the path of the application. */
  async function setVencimiento(dia: string) {
    return inRollback(ADMIN, async (tx) => {
      const f = await createSolicitudFixture(tx);
      await actAs(tx, 'rol_programador', f.p1);
      return tx.elemento_solicitado.update({
        where: { id: f.tarjetaIds[0] },
        data: { fecha_vencimiento: dateOnlyToDate(dia) },
        select: { fecha_vencimiento: true },
      });
    });
  }

  it('accepts tomorrow and gives it back as the same day', async () => {
    const tomorrow = tomorrowLocal();
    expect(isValidVencimiento(tomorrow)).toBe(true);
    const saved = await setVencimiento(tomorrow);
    expect(dateToDateOnly(saved.fecha_vencimiento!)).toBe(tomorrow);
  });

  it('rejects today', async () => {
    const today = todayLocal();
    expect(isValidVencimiento(today)).toBe(false);
    await expectDatabaseRejection(setVencimiento(today), /al menos un día posterior/);
  });

  it('rejects yesterday', async () => {
    const yesterday = dateToDateOnly(new Date(dateOnlyToDate(todayLocal()).getTime() - 86_400_000));
    expect(isValidVencimiento(yesterday)).toBe(false);
    await expectDatabaseRejection(setVencimiento(yesterday), /al menos un día posterior/);
  });
});
