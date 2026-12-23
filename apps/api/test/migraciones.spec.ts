// The migration runner (HT-28, D-156), against a temporary database of its own and a temporary folder.
import { mkdtemp, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { databaseUrl, readConnection } from '../scripts/lib/connection.ts';
import { migrateDatabase } from '../scripts/lib/migrate-database.ts';

const TEMPORARY = 'inventario_pruebas_migraciones';

let dir: string;

async function run(database: string, sql: string): Promise<pg.QueryResult> {
  const client = new pg.Client({
    connectionString: databaseUrl(readConnection().adminUrl, database),
  });
  await client.connect();
  try {
    return await client.query(sql);
  } finally {
    await client.end();
  }
}

const drop = () => run('postgres', `DROP DATABASE IF EXISTS ${TEMPORARY} WITH (FORCE)`);
const write = (name: string, sql: string) => writeFile(path.join(dir, name), sql);
const migrate = () => migrateDatabase({ name: TEMPORARY, dir });
const applied = async () =>
  (await run(TEMPORARY, 'SELECT nombre FROM control.migracion ORDER BY nombre')).rows.map(
    (row: { nombre: string }) => row.nombre,
  );

beforeEach(async () => {
  await drop();
  await run('postgres', `CREATE DATABASE ${TEMPORARY}`);
  dir = await mkdtemp(path.join(tmpdir(), 'migraciones-'));
  await write('0001_tabla.sql', 'CREATE TABLE prueba (n int);\nINSERT INTO prueba VALUES (1);\n');
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

afterAll(async () => {
  await drop();
});

describe('migrateDatabase', () => {
  it('applies the pending files in order and only once', async () => {
    await write('0002_dato.sql', 'INSERT INTO prueba VALUES (2);');
    expect(await migrate()).toEqual(['0001_tabla.sql', '0002_dato.sql']);
    expect(await migrate()).toEqual([]);

    await write('0003_dato.sql', 'INSERT INTO prueba VALUES (3);');
    expect(await migrate()).toEqual(['0003_dato.sql']);
    expect((await run(TEMPORARY, 'SELECT n FROM prueba')).rows).toHaveLength(3);
  });

  it('leaves nothing of a file that fails, and keeps the earlier ones', async () => {
    await write('0002_falla.sql', 'INSERT INTO prueba VALUES (2);\nSELECT * FROM no_existe;');
    await expect(migrate()).rejects.toThrow('0002_falla.sql failed');
    expect(await applied()).toEqual(['0001_tabla.sql']);
    expect((await run(TEMPORARY, 'SELECT n FROM prueba')).rows).toEqual([{ n: 1 }]);
  });

  it('applies each file once when two runs start together', async () => {
    const results = await Promise.all([migrate(), migrate()]);
    expect(results.flat()).toEqual(['0001_tabla.sql']);
  });

  it('accepts other line endings in an applied file, but not another content', async () => {
    await migrate();
    await write(
      '0001_tabla.sql',
      'CREATE TABLE prueba (n int);\r\nINSERT INTO prueba VALUES (1);\r\n',
    );
    expect(await migrate()).toEqual([]);

    await write('0001_tabla.sql', 'CREATE TABLE prueba (n bigint);');
    await expect(migrate()).rejects.toThrow('changed after it was applied');
  });

  it('stops if an applied file is missing', async () => {
    await migrate();
    await unlink(path.join(dir, '0001_tabla.sql'));
    await expect(migrate()).rejects.toThrow('no longer in db/migraciones/');
  });

  it('stops if a new file comes before an applied one', async () => {
    await migrate();
    await write('0000_tarde.sql', 'SELECT 1;');
    await expect(migrate()).rejects.toThrow('Renumber it');
  });

  it.each([
    ['0001_repetido.sql', 'SELECT 1;', 'Two migrations have the number 0001'],
    ['2_corto.sql', 'SELECT 1;', 'Invalid migration name'],
    ['0002_commit.sql', 'SELECT 1;\nCOMMIT;', 'must not open or close a transaction'],
  ])('rejects %s before applying anything', async (name, sql, message) => {
    await write(name, sql);
    await expect(migrate()).rejects.toThrow(message);
    await expect(run(TEMPORARY, 'SELECT n FROM prueba')).rejects.toThrow('does not exist');
  });

  it('keeps its table out of reach of the application roles', async () => {
    await migrate();
    for (const role of ['rol_administrador', 'rol_dba', 'rol_programador', 'rol_login']) {
      await expect(
        run(TEMPORARY, `SET ROLE ${role}; SELECT * FROM control.migracion`),
      ).rejects.toThrow('permission denied');
    }
  });
});
