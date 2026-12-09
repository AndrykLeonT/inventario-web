// SugerenciasService through the real path (HT-27). The matching rules (case, spaces, accents, deleted
// services) are tested in db/05_pruebas.sql T11; here: roles, whitelist and limits.
import { afterAll, describe, expect, it } from 'vitest';
import { SugerenciasService } from '../src/sugerencias/sugerencias.service.js';
import { closeDatabase, database, expectDatabaseRejection } from './utils/transaction.ts';

afterAll(closeDatabase);

const service = new SugerenciasService(database);

describe('SugerenciasService.buscar', () => {
  it.each(['rol_programador', 'rol_dba', 'rol_administrador'] as const)(
    '%s gets suggestions (an empty list when there is nothing yet)',
    async (rol) => {
      await expect(service.buscar({ rol, usuarioId: 1 }, 'motor', 'maria')).resolves.toEqual([]);
      await expect(
        service.buscar({ rol, usuarioId: 1 }, 'lenguaje_framework', ''),
      ).resolves.toEqual([]);
    },
  );

  it('rol_login cannot ask for them (it has no use for them)', async () => {
    await expectDatabaseRejection(
      service.buscar({ rol: 'rol_login' }, 'motor', 'x'),
      /permission denied/i,
    );
  });

  it('rejects a field outside the whitelist before reaching the database', async () => {
    await expect(
      service.buscar({ rol: 'rol_programador', usuarioId: 1 }, 'contrasena_hash' as never, 'x'),
    ).rejects.toThrow('Unknown suggestion field');
  });

  it('rejects invalid limits', async () => {
    const context = { rol: 'rol_programador', usuarioId: 1 } as const;
    await expect(service.buscar(context, 'motor', 'x', 0)).rejects.toThrow('limite');
    await expect(service.buscar(context, 'motor', 'x', 1.5)).rejects.toThrow('limite');
  });

  it('caps a huge limit instead of failing', async () => {
    await expect(
      service.buscar({ rol: 'rol_programador', usuarioId: 1 }, 'motor', 'x', 100000),
    ).resolves.toEqual([]);
  });

  it('takes a quote or a wildcard in the search as plain text', async () => {
    const context = { rol: 'rol_programador', usuarioId: 1 } as const;
    await expect(service.buscar(context, 'motor', `'; DROP TABLE usuario; --`)).resolves.toEqual(
      [],
    );
    await expect(service.buscar(context, 'motor', '%')).resolves.toEqual([]);
  });
});
