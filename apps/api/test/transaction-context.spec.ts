import { describe, expect, it } from 'vitest';
import {
  type TransactionContext,
  ROLES_BASE,
  rolBaseDe,
  validateContext,
} from '../src/prisma/transaction-context.js';

const UUID = '3f2b8c1e-5a4d-4c8e-9b7a-1d2e3f4a5b6c';

describe('rolBaseDe', () => {
  it('maps the role of the session to the database role', () => {
    expect(rolBaseDe('programador')).toBe('rol_programador');
    expect(rolBaseDe('trabajador')).toBe('rol_dba');
    expect(rolBaseDe('administrador')).toBe('rol_administrador');
  });

  it('rejects an unknown role', () => {
    expect(() => rolBaseDe('root' as never)).toThrow('Unknown user role');
  });
});

describe('validateContext', () => {
  it('accepts every database role and sets no variables when none is given', () => {
    for (const rol of ROLES_BASE) expect(validateContext({ rol })).toEqual([]);
  });

  it('turns the optional fields into app.* variables', () => {
    expect(
      validateContext({
        rol: 'rol_dba',
        usuarioId: 7,
        solicitudId: 12,
        accion: 'restaurar',
        nota: 'Se eliminó por error',
        cambioId: UUID.toUpperCase(),
      }),
    ).toEqual([
      ['app.usuario_id', '7'],
      ['app.solicitud_id', '12'],
      ['app.accion', 'restaurar'],
      ['app.nota', 'Se eliminó por error'],
      ['app.cambio_id', UUID],
    ]);
  });

  it.each([
    ['unknown role', { rol: 'postgres' }, 'Unknown database role'],
    ['SQL injected in the role', { rol: 'rol_dba; DROP TABLE usuario' }, 'Unknown database role'],
    ['negative user', { rol: 'rol_dba', usuarioId: -1 }, 'usuarioId'],
    ['zero user', { rol: 'rol_dba', usuarioId: 0 }, 'usuarioId'],
    ['decimal user', { rol: 'rol_dba', usuarioId: 1.5 }, 'usuarioId'],
    ['text user', { rol: 'rol_dba', usuarioId: '1; DROP' }, 'usuarioId'],
    ['NaN request', { rol: 'rol_dba', solicitudId: Number.NaN }, 'solicitudId'],
    ['unknown action', { rol: 'rol_dba', accion: 'borrar' }, 'Unknown action'],
    ['malformed uuid', { rol: 'rol_dba', cambioId: 'no-es-uuid' }, 'cambioId'],
    ['note that is not text', { rol: 'rol_dba', nota: 5 }, 'nota'],
  ])('rejects %s', (_name, context, message) => {
    expect(() => validateContext(context as unknown as TransactionContext)).toThrow(message);
  });
});
