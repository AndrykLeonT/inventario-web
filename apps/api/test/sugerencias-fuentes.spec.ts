// The registry of the suggestions against the real database (HT-07, D-91): every table and column it names exists,
// and the function that normalizes each entity is the one of its unique index, so that "the same once normalized"
// means what the database would refuse to save. If someone changes an index and not the registry (or the other way
// round), this fails.
import { ENTIDADES_SUGERENCIA } from '@inventario/shared';
import pg from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { TEST_DATABASE, databaseUrl, readConnection } from '../scripts/lib/create-database.ts';
import { FUENTES, type Fuente } from '../src/sugerencias/fuentes.js';
import { closeDatabase, prisma } from './utils/transaction.ts';

afterAll(closeDatabase);

const entradas = Object.entries(FUENTES) as [string, Fuente][];

/** The catalog is read with the superuser: app_api has no privileges on the tables, and information_schema only shows what the user may touch. */
async function leerColumnas(): Promise<{ table_name: string; column_name: string }[]> {
  const client = new pg.Client({
    connectionString: databaseUrl(readConnection().adminUrl, TEST_DATABASE),
  });
  await client.connect();
  try {
    const { rows } = await client.query<{ table_name: string; column_name: string }>(
      `SELECT c.relname AS table_name, a.attname AS column_name
         FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND a.attnum > 0 AND NOT a.attisdropped AND c.relkind = 'r'`,
    );
    return rows;
  } finally {
    await client.end();
  }
}

describe('the registry of the suggestions', () => {
  it('has every entity that can be asked for, except the two free texts', () => {
    expect(Object.keys(FUENTES).sort()).toEqual(
      ENTIDADES_SUGERENCIA.filter((e) => e !== 'lenguaje_framework' && e !== 'motor').sort(),
    );
  });

  it('every table and column that it names exists, with the columns that it needs', async () => {
    const columnas = await leerColumnas();
    const existe = (tabla: string, columna: string) =>
      columnas.some((c) => c.table_name === tabla && c.column_name === columna);
    for (const [entidad, f] of entradas) {
      expect(existe(f.tabla, 'id'), `${entidad}.id`).toBe(true);
      expect(existe(f.tabla, f.columna), `${entidad}.${f.columna}`).toBe(true);
      expect(existe(f.tabla, 'eliminado_en'), `${entidad}.eliminado_en`).toBe(f.conEliminado);
      expect(existe(f.tabla, 'activo'), `${entidad}.activo`).toBe(f.conActivo);
      if (f.porDependencia)
        expect(existe(f.tabla, 'dependencia_id'), `${entidad}.dependencia_id`).toBe(true);
    }
  });

  it('normalizes with the same function as the unique index of its table', async () => {
    const indices = await prisma.$queryRaw<{ tablename: string; indexdef: string }[]>`
      SELECT tablename, indexdef FROM pg_indexes
       WHERE schemaname = 'public' AND indexdef LIKE 'CREATE UNIQUE INDEX%' AND indexdef LIKE '%normalizar_%'`;
    // An IP that can be chosen is not a name that is created: its table is not unique by a normalized name
    for (const [entidad, f] of entradas.filter(([, f]) => !f.condicion)) {
      const delTabla = indices.filter((i) => i.tablename === f.tabla);
      expect(delTabla.length, `${entidad} has a unique index with normalizar_*`).toBeGreaterThan(0);
      // PostgreSQL writes the expression as `normalizar_texto((nombre)::text)`
      const funcion = new RegExp(`normalizar_${f.normalizador}\\(\\(?${f.columna}\\)?(::text)?\\)`);
      expect(
        delTabla.some((i) => funcion.test(i.indexdef)),
        `${entidad}: ${funcion} in ${delTabla.map((i) => i.indexdef).join(' | ')}`,
      ).toBe(true);
      // the records that are deleted logically are only counted while they are current
      if (f.conEliminado) {
        expect(
          delTabla.some((i) => funcion.test(i.indexdef) && /eliminado_en IS NULL/.test(i.indexdef)),
          `${entidad}: the index is partial`,
        ).toBe(true);
      }
    }
  });
});
