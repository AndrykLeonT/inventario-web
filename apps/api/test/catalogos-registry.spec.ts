// The registry of the catalogs (HT-11) against the real database: it must know EVERY column that points at a catalog.
// "En uso" is computed from that list, so a missing column would show 0 for a value that is in use and offer to
// delete it. The foreign keys (ON DELETE RESTRICT) would stop the delete anyway, but the screen would lie.
import { describe, expect, it } from 'vitest';
import { CATALOGOS } from '@inventario/shared';
import { DEFINICIONES, indiceUnico } from '../src/catalogos/catalogos.registry.js';
import { asAdmin } from './utils/db.ts';

describe('the registry of the catalogs', () => {
  it('lists exactly the columns that point at each catalog', async () => {
    const actual = await asAdmin(async (client) => {
      const { rows } = await client.query<{ catalogo: string; tabla: string; columna: string }>(
        `SELECT c.confrelid::regclass::text AS catalogo, c.conrelid::regclass::text AS tabla, a.attname AS columna
           FROM pg_constraint c
           JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
          WHERE c.contype = 'f' AND cardinality(c.conkey) = 1`,
      );
      return rows.filter((row) => (CATALOGOS as readonly string[]).includes(row.catalogo));
    });
    for (const catalogo of CATALOGOS) {
      const real = actual
        .filter((row) => row.catalogo === catalogo)
        .map((row) => `${row.tabla}.${row.columna}`)
        .sort();
      const registered = DEFINICIONES[catalogo].usos.map((u) => `${u.tabla}.${u.columna}`).sort();
      expect(registered, catalogo).toEqual(real);
    }
  });

  it('only has foreign keys of one column towards the catalogs (the query above would miss another kind)', async () => {
    const composite = await asAdmin(async (client) => {
      const { rows } = await client.query<{ catalogo: string }>(
        `SELECT c.confrelid::regclass::text AS catalogo FROM pg_constraint c
          WHERE c.contype = 'f' AND cardinality(c.conkey) > 1`,
      );
      return rows.filter((row) => (CATALOGOS as readonly string[]).includes(row.catalogo));
    });
    expect(composite).toEqual([]);
  });

  it('every catalog is a table with id, nombre and activo, and has the unique index of its name', async () => {
    await asAdmin(async (client) => {
      for (const catalogo of CATALOGOS) {
        const { rows: columns } = await client.query<{ column_name: string }>(
          `SELECT column_name FROM information_schema.columns WHERE table_name = $1`,
          [DEFINICIONES[catalogo].tabla],
        );
        const names = columns.map((c) => c.column_name);
        expect(names, catalogo).toEqual(expect.arrayContaining(['id', 'nombre', 'activo']));
        const { rows: indexes } = await client.query(
          `SELECT 1 FROM pg_indexes WHERE indexname = $1 AND indexdef LIKE '%UNIQUE%'`,
          [indiceUnico(catalogo)],
        );
        expect(indexes, indiceUnico(catalogo)).toHaveLength(1);
      }
    });
  });
});
