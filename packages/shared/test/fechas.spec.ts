// Date utilities (HT-23): the limits of the day and of the year in America/Mazatlan (UTC-7 all year since
// 2022, so the local day changes at 07:00 UTC). `now` is always given, so no test depends on the clock.
import { describe, expect, it } from 'vitest';
import {
  TIME_ZONE,
  addDays,
  dateOnlyToDate,
  dateToDateOnly,
  isDateOnly,
  isSameLocalDay,
  isValidVencimiento,
  todayLocal,
  tomorrowLocal,
} from '../src/fechas.js';

const at = (iso: string) => new Date(iso);

describe('todayLocal', () => {
  it('is the zone of reference of the database', () => {
    expect(TIME_ZONE).toBe('America/Mazatlan');
  });

  it('changes the day at 07:00 UTC, not at midnight UTC', () => {
    expect(todayLocal(at('2026-12-14T06:59:59Z'))).toBe('2026-12-13');
    expect(todayLocal(at('2026-12-14T07:00:00Z'))).toBe('2026-12-14');
    expect(todayLocal(at('2026-12-15T06:59:59Z'))).toBe('2026-12-14');
  });

  it('does not take the UTC day at 8 p.m. local, which is already tomorrow in UTC', () => {
    const evening = at('2026-12-15T03:00:00Z'); // 20:00 on the 14th in Mazatlán
    expect(evening.toISOString().slice(0, 10)).toBe('2026-12-15'); // what NOT to use
    expect(todayLocal(evening)).toBe('2026-12-14');
  });

  it('changes the year at 07:00 UTC of January 1st', () => {
    expect(todayLocal(at('2027-01-01T06:59:59Z'))).toBe('2026-12-31');
    expect(todayLocal(at('2027-01-01T07:00:00Z'))).toBe('2027-01-01');
  });

  it('does not depend on the zone of the machine', () => {
    const before = process.env.TZ;
    try {
      for (const tz of ['UTC', 'Asia/Tokyo', 'America/Mexico_City']) {
        process.env.TZ = tz;
        expect(todayLocal(at('2026-12-14T06:59:59Z')), tz).toBe('2026-12-13');
      }
    } finally {
      if (before === undefined) delete process.env.TZ;
      else process.env.TZ = before;
    }
  });

  it('rejects an invalid instant', () => {
    expect(() => todayLocal(new Date('no es una fecha'))).toThrow();
  });
});

describe('addDays and tomorrowLocal', () => {
  it('crosses the end of a month and of a year', () => {
    expect(addDays('2026-12-14', 1)).toBe('2026-12-15');
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
  });

  it('knows leap years', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2028-02-29', 1)).toBe('2028-03-01');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
  });

  it('adds many days and zero', () => {
    expect(addDays('2026-12-14', 0)).toBe('2026-12-14');
    expect(addDays('2026-12-14', 365)).toBe('2027-12-14');
  });

  it('refuses a day that does not exist or a non-integer count', () => {
    expect(() => addDays('2026-02-30', 1)).toThrow(/Not a day/);
    expect(() => addDays('2026-12-14', 1.5)).toThrow(/integer/);
  });

  it('tomorrow follows the local day, also near the changes', () => {
    expect(tomorrowLocal(at('2026-12-14T06:59:59Z'))).toBe('2026-12-14');
    expect(tomorrowLocal(at('2026-12-14T07:00:00Z'))).toBe('2026-12-15');
    expect(tomorrowLocal(at('2026-12-15T03:00:00Z'))).toBe('2026-12-15');
    expect(tomorrowLocal(at('2027-01-01T06:59:59Z'))).toBe('2027-01-01');
    expect(tomorrowLocal(at('2028-02-29T12:00:00Z'))).toBe('2028-03-01');
  });
});

describe('isSameLocalDay', () => {
  it('compares the local days, not the UTC ones', () => {
    expect(isSameLocalDay(at('2026-12-14T07:00:00Z'), at('2026-12-15T06:59:59Z'))).toBe(true);
    expect(isSameLocalDay(at('2026-12-14T06:59:59Z'), at('2026-12-14T07:00:00Z'))).toBe(false);
    // the same UTC day, two different local days
    expect(isSameLocalDay(at('2026-12-14T01:00:00Z'), at('2026-12-14T20:00:00Z'))).toBe(false);
  });
});

describe('isValidVencimiento', () => {
  const now = at('2026-12-15T03:00:00Z'); // 20:00 on December 14th in Mazatlán

  it('accepts from tomorrow on and rejects today and the past', () => {
    expect(isValidVencimiento('2026-12-15', now)).toBe(true);
    expect(isValidVencimiento('2027-06-01', now)).toBe(true);
    expect(isValidVencimiento('2026-12-14', now)).toBe(false); // today
    expect(isValidVencimiento('2026-12-13', now)).toBe(false);
    expect(isValidVencimiento('2020-01-01', now)).toBe(false);
  });

  it('moves at the limit of the day', () => {
    expect(isValidVencimiento('2026-12-14', at('2026-12-14T06:59:59Z'))).toBe(true); // still the 13th
    expect(isValidVencimiento('2026-12-14', at('2026-12-14T07:00:00Z'))).toBe(false); // already the 14th
  });

  it('rejects what is not a real day', () => {
    for (const value of [
      '2026-02-30',
      '2026-13-01',
      '2026-12-32',
      '14/12/2026',
      '2026-1-1',
      '',
      null,
      undefined,
      20261215,
    ]) {
      expect(isValidVencimiento(value, now), String(value)).toBe(false);
    }
  });
});

describe('isDateOnly', () => {
  it('accepts real days only', () => {
    expect(isDateOnly('2028-02-29')).toBe(true);
    expect(isDateOnly('2027-02-29')).toBe(false);
    expect(isDateOnly('0000-01-01')).toBe(false);
    expect(isDateOnly(new Date())).toBe(false);
  });
});

describe('dateOnlyToDate and dateToDateOnly (Prisma date columns)', () => {
  it('goes to midnight UTC and back without moving the day', () => {
    const date = dateOnlyToDate('2026-12-14');
    expect(date.toISOString()).toBe('2026-12-14T00:00:00.000Z');
    expect(dateToDateOnly(date)).toBe('2026-12-14');
  });

  it('round-trips the days that a local conversion would move', () => {
    for (const day of ['2026-01-01', '2026-12-31', '2028-02-29', '2026-03-08']) {
      expect(dateToDateOnly(dateOnlyToDate(day)), day).toBe(day);
    }
  });

  it('does not depend on the zone of the machine', () => {
    const before = process.env.TZ;
    try {
      for (const tz of ['UTC', 'Pacific/Auckland', 'America/Mazatlan']) {
        process.env.TZ = tz;
        expect(dateToDateOnly(dateOnlyToDate('2026-12-14')), tz).toBe('2026-12-14');
      }
    } finally {
      if (before === undefined) delete process.env.TZ;
      else process.env.TZ = before;
    }
  });

  it('refuses a day that does not exist and an invalid date', () => {
    expect(() => dateOnlyToDate('2026-02-30')).toThrow(/Not a day/);
    expect(() => dateToDateOnly(new Date('x'))).toThrow(/Invalid/);
  });
});
