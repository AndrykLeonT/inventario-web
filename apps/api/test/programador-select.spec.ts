// The column lists in the code (src/prisma/programador-select.ts) must be exactly what the database allows
// rol_programador to read (db/03_roles.sql). If they drift apart this fails, in either direction.
import { describe, expect, it } from 'vitest';
import { PROGRAMADOR_SELECTS } from '../src/prisma/programador-select.js';
import { asAdmin } from './utils/db.ts';

interface ColumnRow {
  tabla: string;
  columna: string;
  permitida: boolean;
}

/** Every column of every table, and whether rol_programador can SELECT it. */
const readableColumns = () =>
  asAdmin(async (c) => {
    const { rows } = await c.query<ColumnRow>(`
      SELECT c.relname AS tabla, a.attname AS columna,
             has_column_privilege('rol_programador', c.oid, a.attnum, 'SELECT') AS permitida
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
        JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
       WHERE c.relkind = 'r'`);
    return rows;
  });

describe('programador select lists', () => {
  it.each(Object.entries(PROGRAMADOR_SELECTS))(
    '%s: the list is exactly the columns the database allows',
    async (tabla, select) => {
      const allowed = (await readableColumns())
        .filter((r) => r.tabla === tabla && r.permitida)
        .map((r) => r.columna)
        .sort();
      expect(Object.keys(select).sort()).toEqual(allowed);
    },
  );

  it('every table where the programador reads only some columns has its list', async () => {
    const byTable = new Map<string, { total: number; allowed: number }>();
    for (const row of await readableColumns()) {
      const count = byTable.get(row.tabla) ?? { total: 0, allowed: 0 };
      count.total += 1;
      if (row.permitida) count.allowed += 1;
      byTable.set(row.tabla, count);
    }
    const partial = [...byTable]
      .filter(([, { total, allowed }]) => allowed > 0 && allowed < total)
      .map(([tabla]) => tabla)
      .sort();
    expect(partial).toEqual(Object.keys(PROGRAMADOR_SELECTS).sort());
  });
});
