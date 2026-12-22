// Dates of the application (HT-23, D-90, D-92). The whole system lives in ONE time zone, America/Mazatlan,
// the one the database is set to (db/00) and the one `hoy_local()` uses (db/01). Everything here names the
// zone explicitly and never reads the one of the machine, so the answer is the same in the API, in the
// browser and in a container with another TZ. `TZ` in the containers only makes logs agree.
//
// A "day" (the vencimiento of a project, a servicio, a tarjeta...) travels as text `YYYY-MM-DD`, never as a
// `Date`: `new Date().toISOString().slice(0, 10)` gives the UTC day, and from 5 p.m. in Mazatlán (UTC-7) that
// is already tomorrow. The only place where a day becomes a `Date` is Prisma's `date` columns, which read and
// write it as midnight UTC: use `dateOnlyToDate()` and `dateToDateOnly()` there.

/** Zone of reference of the whole application. It must equal the `timezone` of the database (tested). */
export const TIME_ZONE = 'America/Mazatlan';

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

const localDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** A real calendar day as `YYYY-MM-DD` (`2026-02-30` is not one). */
export function isDateOnly(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = DATE_ONLY.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < 1) return false;
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function requireDateOnly(value: string): string {
  if (!isDateOnly(value)) throw new Error(`Not a day (YYYY-MM-DD): ${String(value)}`);
  return value;
}

/** The day it is, in America/Mazatlan, at the instant `now`. */
export function todayLocal(now: Date = new Date()): string {
  const parts = Object.fromEntries(localDay.formatToParts(now).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

const localTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/Mazatlan',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** The time of day in America/Mazatlan, `HH:mm`. */
export const timeLocal = (instant: Date): string => localTime.format(instant);

/** `dateOnly` plus `days` calendar days (negative to go back). */
export function addDays(dateOnly: string, days: number): string {
  if (!Number.isInteger(days)) throw new Error(`days must be an integer: ${String(days)}`);
  const date = dateOnlyToDate(requireDateOnly(dateOnly));
  date.setUTCDate(date.getUTCDate() + days);
  return dateToDateOnly(date);
}

/** The next day: the earliest valid vencimiento, and the one that cancelling a solicitud sets (D-68, D-92). */
export function tomorrowLocal(now: Date = new Date()): string {
  return addDays(todayLocal(now), 1);
}

/** `dateOnly` plus `months` calendar months; if that month is shorter, its last day. */
export function addMonths(dateOnly: string, months: number): string {
  const [year, month, day] = requireDateOnly(dateOnly).split('-').map(Number) as [
    number,
    number,
    number,
  ];
  // Day 0 of the month after the one that is wanted is the last day of the wanted one
  const last = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return dateToDateOnly(new Date(Date.UTC(year, month - 1 + months, Math.min(day, last))));
}

/**
 * The first day that the calendar of the web lets a person choose for a vencimiento: one month after today (the first
 * month is blocked, D-92). If that month is shorter, its last day. The API and the database only ask for tomorrow.
 */
export function minVencimientoCalendario(now: Date = new Date()): string {
  return addMonths(todayLocal(now), 1);
}

/** Whether two instants fall on the same day of America/Mazatlan. */
export function isSameLocalDay(a: Date, b: Date): boolean {
  return todayLocal(a) === todayLocal(b);
}

/**
 * Whether `value` can be saved as a fecha_vencimiento: a real day that is at least one day after today.
 * Same rule as the database trigger `validar_fecha_vencimiento` (db/02): it rejects `<= hoy_local()`.
 * (An already expired record can still be edited: the rule only applies when the date is set or changed.)
 */
export function isValidVencimiento(value: unknown, now: Date = new Date()): value is string {
  return isDateOnly(value) && value > todayLocal(now);
}

/** A day as the `Date` that Prisma expects for a `date` column: midnight UTC of that day. */
export function dateOnlyToDate(dateOnly: string): Date {
  const [year, month, day] = requireDateOnly(dateOnly).split('-').map(Number);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date;
}

/** The day of a `date` column that Prisma returned (midnight UTC), as `YYYY-MM-DD`. */
export function dateToDateOnly(date: Date): string {
  if (Number.isNaN(date.getTime())) throw new Error('Invalid date.');
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
