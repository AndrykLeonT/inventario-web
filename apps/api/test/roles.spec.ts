// Role-based rejection tests directly against the database (D-97): what each role can NOT do,
// with a positive control to check that the rejection is not just "everything fails".
// They also serve as an example for the rejection tests of the following stories.
import { describe, expect, it } from 'vitest';
import { TEST_DATABASE } from '../scripts/lib/create-database.ts';
import { ROLES, asAdmin, expectRejection, inTransactionAs } from './utils/db.ts';

describe('isolated test database', () => {
  it('is not the development database and has the schema loaded', async () => {
    expect(TEST_DATABASE).not.toBe('inventario');
    await asAdmin(async (c) => {
      const { rows } = await c.query<{
        database: string;
        tables: string;
        triggers: string;
        policies: string;
      }>(`
        SELECT current_database() AS database,
               (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public') AS tables,
               (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal) AS triggers,
               (SELECT count(*) FROM pg_policies) AS policies`);
      expect(rows[0].database).toBe(TEST_DATABASE);
      expect(Number(rows[0].tables)).toBeGreaterThan(0);
      expect(Number(rows[0].triggers)).toBeGreaterThan(0);
      expect(Number(rows[0].policies)).toBeGreaterThan(0);

      const admin = await c.query(`SELECT 1 FROM usuario WHERE usuario = 'admin'`);
      expect(admin.rowCount).toBe(1); // the db/04 seed
    });
  });

  it('tests leave no data behind (everything ends in ROLLBACK)', async () => {
    await asAdmin(async (c) => {
      await c.query(`INSERT INTO dependencia (nombre) VALUES ('Dependencia de paso')`);
    });
    await asAdmin(async (c) => {
      const { rowCount } = await c.query(
        `SELECT 1 FROM dependencia WHERE nombre = 'Dependencia de paso'`,
      );
      expect(rowCount).toBe(0);
    });
  });
});

describe('app_api without assuming a role (D-97)', () => {
  it('cannot read or write anything', async () => {
    await inTransactionAs(null, 1, async (c) => {
      await expectRejection(c, 'SELECT 1 FROM usuario');
      await expectRejection(c, 'SELECT 1 FROM proyecto');
      await expectRejection(c, `INSERT INTO dependencia (nombre) VALUES ('x')`);
    });
  });
});

describe('rol_programador', () => {
  it('does not see the Notes, the password or the general inventory', async () => {
    await inTransactionAs('rol_programador', 1, async (c) => {
      await expectRejection(c, 'SELECT notas FROM solicitud');
      await expectRejection(c, 'SELECT * FROM solicitud'); // a SELECT * also asks for the Notes
      await expectRejection(c, 'SELECT contrasena_hash FROM usuario');
      await expectRejection(c, 'SELECT lenguaje_framework FROM aplicacion');
      await expectRejection(c, 'SELECT motor FROM base_datos');
      await expectRejection(c, 'SELECT 1 FROM historial_cambios');
    });
  });

  it('only gets suggestions for the allowed fields', async () => {
    await inTransactionAs('rol_programador', 1, async (c) => {
      // The message comes from the database (db/02), which is in Spanish.
      await expectRejection(c, `SELECT * FROM sugerencias_texto('contrasena_hash', 'x')`, {
        pattern: /Campo no permitido/,
      });
      // Positive control: with an allowed field it does work.
      const { rows } = await c.query(`SELECT * FROM sugerencias_texto('motor', 'x')`);
      expect(rows).toEqual([]);
    });
  });

  it('positive control: can read what belongs to it', async () => {
    await inTransactionAs('rol_programador', 1, async (c) => {
      await c.query('SELECT id, nombre FROM proyecto');
      await c.query('SELECT id, folio, estado FROM solicitud');
    });
  });
});

describe('rol_dba and rol_administrador', () => {
  it.each(['rol_dba', 'rol_administrador'] as const)(
    "%s cannot read anyone's password",
    async (role) => {
      await inTransactionAs(role, 1, async (c) => {
        await expectRejection(c, 'SELECT contrasena_hash FROM usuario');
        // Positive control: the inventory is theirs.
        await c.query('SELECT count(*) FROM proyecto');
      });
    },
  );
});

describe('historial_cambios (D-84, D-97)', () => {
  it.each(ROLES)('%s cannot insert, update or delete', async (role) => {
    await inTransactionAs(role, 1, async (c) => {
      await expectRejection(c, 'INSERT INTO historial_cambios DEFAULT VALUES');
      await expectRejection(c, `UPDATE historial_cambios SET nota = 'x'`);
      await expectRejection(c, 'DELETE FROM historial_cambios');
    });
  });
});

describe('expectRejection', () => {
  it('fails if the query runs without error', async () => {
    await asAdmin(async (c) => {
      await expect(expectRejection(c, 'SELECT 1')).rejects.toThrow('ran without error');
    });
  });

  it('fails if the error is not a permission one (a syntax error does not count as a rejection)', async () => {
    await asAdmin(async (c) => {
      await expect(expectRejection(c, 'SELEC 1')).rejects.toThrow('Expected a rejection');
    });
  });
});
