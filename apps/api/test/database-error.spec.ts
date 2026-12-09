// Reading and translating what PostgreSQL said (HT-06). No database: the errors are built with the shape
// Prisma gives them (meta.driverAdapterError.cause).
import { describe, expect, it } from 'vitest';
import {
  RegistroConflictError,
  RegistroNotFoundError,
  readDatabaseError,
  translateDatabaseError,
  translateServicioError,
} from '../src/prisma/database-error.js';

const prismaError = (originalCode: string, originalMessage: string, extra: object = {}) => ({
  code: 'P2039',
  message: 'User was denied access on the database',
  meta: { driverAdapterError: { cause: { originalCode, originalMessage, ...extra } } },
});

describe('readDatabaseError', () => {
  it('reads the SQLSTATE and the real message, not the one of Prisma', () => {
    const detail = readDatabaseError(prismaError('42501', 'permission denied for table proyecto'));
    expect(detail).toEqual({
      code: '42501',
      message: 'permission denied for table proyecto',
      constraint: undefined,
    });
  });

  it('finds the constraint in the message, or in the cause', () => {
    const inMessage = readDatabaseError(
      prismaError('23505', 'duplicate key value violates unique constraint "uq_ip_direccion"'),
    );
    expect(inMessage.constraint).toBe('uq_ip_direccion');
    const inCause = readDatabaseError(
      prismaError('23505', 'duplicate key', { constraint: { index: 'uq_red_nombre' } }),
    );
    expect(inCause.constraint).toBe('uq_red_nombre');
  });

  it('reads the error of a failed COMMIT, which carries the cause directly', () => {
    const message = 'El servicio 11 (api) no tiene su fila de extensión';
    const atCommit = Object.assign(new Error(message), {
      name: 'DriverAdapterError',
      cause: { originalCode: '23514', originalMessage: message },
    });
    expect(readDatabaseError(atCommit)).toMatchObject({ code: '23514', message });
  });

  it('an error that is not from the database gives its message', () => {
    expect(readDatabaseError(new Error('boom'))).toEqual({ message: 'boom' });
    expect(readDatabaseError('texto')).toEqual({ message: 'texto' });
  });
});

describe('translateDatabaseError', () => {
  const conflict = (error: unknown) => {
    const translated = translateDatabaseError(error);
    expect(translated).toBeInstanceOf(RegistroConflictError);
    return translated as RegistroConflictError;
  };

  it('deleting with current dependents', () => {
    const e = conflict(
      prismaError('23503', 'No se puede eliminar el proyecto: tiene servicios vigentes'),
    );
    expect(e.kind).toBe('dependientes_vigentes');
    expect(e.message).toBe('No se puede eliminar el proyecto: tiene servicios vigentes');
  });

  it('restoring with a deleted parent', () => {
    const e = conflict(
      prismaError(
        '23503',
        'No se puede restaurar: su proyecto está eliminado; restaure primero el proyecto',
      ),
    );
    expect(e.kind).toBe('padre_eliminado');
  });

  it('restoring a value that already exists current', () => {
    const e = conflict(
      prismaError('23505', 'duplicate key value violates unique constraint "uq_ip_direccion"'),
    );
    expect(e.kind).toBe('valor_unico_vigente');
    expect(e.constraint).toBe('uq_ip_direccion');
    expect(e.message).toContain('esa dirección IP');
  });

  it('a unique index without a label still gives a message', () => {
    const e = conflict(
      prismaError('23505', 'duplicate key value violates unique constraint "uq_otra_cosa"'),
    );
    expect(e.message).toContain('ese valor');
  });

  it('restoring without a reason', () => {
    const e = conflict(prismaError('23502', 'Restaurar exige un motivo (app.nota)'));
    expect(e.kind).toBe('motivo_requerido');
  });

  it('a record that does not exist (Prisma P2025)', () => {
    expect(translateDatabaseError({ code: 'P2025' })).toBeInstanceOf(RegistroNotFoundError);
  });

  it('keeps the cause of the original error', () => {
    const original = prismaError('23503', 'No se puede eliminar la VLAN: tiene IP vigentes');
    expect((translateDatabaseError(original) as Error).cause).toBe(original);
  });

  it('anything else comes back unchanged: it is not hidden', () => {
    const permission = prismaError('42501', 'permission denied for table proyecto');
    expect(translateDatabaseError(permission)).toBe(permission);
    const otherForeignKey = prismaError('23503', 'La IP está eliminada y no se puede asignar');
    expect(translateDatabaseError(otherForeignKey)).toBe(otherForeignKey);
    const other = new Error('connection lost');
    expect(translateDatabaseError(other)).toBe(other);
  });
});

describe('translateServicioError', () => {
  const kindOf = (error: unknown) => (error as RegistroConflictError).kind;

  it.each([
    ['23514', 'El servicio 7 (api) no tiene su fila de extensión', 'extension_faltante'],
    ['23514', 'El servicio 7 es de tipo aplicacion, no de tipo api', 'tipo_extension_invalido'],
    [
      '23514',
      'Una base de datos no consume ni consulta otros servicios; solo es consultada',
      'relacion_invalida',
    ],
  ])('%s "%s" -> %s', (code, message, kind) => {
    const error = translateServicioError(prismaError(code, message));
    expect(error).toBeInstanceOf(RegistroConflictError);
    expect(kindOf(error)).toBe(kind);
    expect((error as RegistroConflictError).message).toBe(message);
  });

  it('the check and the unique index of servicio_relacion', () => {
    const same = translateServicioError(
      prismaError('23514', 'new row violates check constraint "ck_servicio_relacion_distintos"'),
    );
    expect(kindOf(same)).toBe('relacion_invalida');
    expect((same as RegistroConflictError).message).toMatch(/consigo mismo/);
    const repeated = translateServicioError(
      prismaError('23505', 'duplicate key value violates unique constraint "uq_servicio_relacion"'),
    );
    expect(kindOf(repeated)).toBe('relacion_invalida');
    expect((repeated as RegistroConflictError).message).toMatch(/ya existe/);
  });

  it('a repeated name says "nombre", not "restaurar" (the same SQLSTATE means another thing here)', () => {
    const message = 'duplicate key value violates unique constraint "uq_servicio_nombre"';
    const error = translateServicioError(prismaError('23505', message));
    expect(kindOf(error)).toBe('nombre_duplicado');
    expect((error as RegistroConflictError).message).not.toMatch(/restaurar/);
    // restoring keeps its own reading of the same error
    expect(kindOf(translateDatabaseError(prismaError('23505', message)))).toBe(
      'valor_unico_vigente',
    );
  });

  it('keeps the cause, and any other error comes back unchanged', () => {
    const original = prismaError('23514', 'El servicio 7 (api) no tiene su fila de extensión');
    expect((translateServicioError(original) as Error).cause).toBe(original);
    const permission = prismaError('42501', 'permission denied for table servicio');
    expect(translateServicioError(permission)).toBe(permission);
    const plain = new Error('boom');
    expect(translateServicioError(plain)).toBe(plain);
  });
});
