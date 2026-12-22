// The single error of the API (HT-25): what each failure becomes. The database cases use the REAL errors of
// PostgreSQL (and of the triggers of db/02) taken from the database of the tests, not invented ones, so that
// if PostgreSQL or a trigger changes its text or its SQLSTATE the test notices.
import {
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
  type ArgumentsHost,
  Logger,
} from '@nestjs/common';
import { ERROR_CODES, isApiErrorBody } from '@inventario/shared';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { ApiExceptionFilter } from '../src/errors/api-exception.filter.js';
import { toApiError } from '../src/errors/to-api-error.js';
import {
  RegistroConflictError,
  RegistroNotFoundError,
  type RegistroConflictKind,
} from '../src/prisma/database-error.js';
import type { ConfigService } from '@nestjs/config';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TransactionService } from '../src/prisma/transaction.service.js';
import { closeDatabase, inRollback, type Tx } from './utils/transaction.ts';
import type { TransactionContext } from '../src/prisma/transaction-context.js';

afterAll(closeDatabase);
afterEach(() => vi.restoreAllMocks());

const ADMIN: TransactionContext = { rol: 'rol_administrador', usuarioId: 1 };
const PROGRAMADOR: TransactionContext = { rol: 'rol_programador', usuarioId: 1 };

/** The error that the database really raises for `fn` (the transaction is rolled back afterwards). */
async function failure(
  context: TransactionContext,
  fn: (tx: Tx) => Promise<unknown>,
): Promise<unknown> {
  let caught: unknown;
  await inRollback(context, async (tx) => {
    try {
      await fn(tx);
    } catch (error) {
      caught = error;
    }
  });
  expect(caught, 'the statement was expected to fail').toBeDefined();
  return caught;
}

/** A project needs its dependencia (NOT NULL), as in the other tests. */
async function newProyecto(tx: Tx, nombre: string) {
  const dependencia = await tx.dependencia.create({ data: { nombre: `Dependencia de ${nombre}` } });
  return tx.proyecto.create({ data: { nombre, dependencia_id: dependencia.id } });
}

/** What English PostgreSQL or the internals would show if it were not translated. */
const LEAKS =
  /violates|constraint|uq_|ck_|relation|column|permission denied|row-level|duplicate key|"/i;

/** The error of a failed statement as the driver of Prisma delivers it, for the cases that cannot be forced. */
const driverError = (originalCode: string, originalMessage: string) => ({
  meta: { driverAdapterError: { cause: { originalCode, originalMessage } } },
});

describe('errors of the database, as PostgreSQL really raises them', () => {
  it('deleting what still has dependents: 409 with the message of the trigger', async () => {
    const error = await failure(ADMIN, async (tx) => {
      const proyecto = await newProyecto(tx, 'Proyecto HT-25 a');
      await tx.servicio.create({
        data: { tipo: 'aplicacion', nombre: 'App HT-25', proyecto_id: proyecto.id },
      });
      await tx.$executeRaw`UPDATE proyecto SET eliminado_en = now() WHERE id = ${proyecto.id}`;
    });
    const { body, unexpected } = toApiError(error);
    expect(unexpected).toBe(false);
    expect(body).toEqual({
      statusCode: 409,
      code: 'dependientes_vigentes',
      message: 'No se puede eliminar el proyecto: tiene servicios vigentes',
    });
  });

  it('restoring without a reason: 422 motivo_requerido, without the internal name of the variable', async () => {
    const error = await failure(ADMIN, async (tx) => {
      const proyecto = await newProyecto(tx, 'Proyecto HT-25 b');
      await tx.$executeRaw`UPDATE proyecto SET eliminado_en = now() WHERE id = ${proyecto.id}`;
      await tx.$executeRaw`UPDATE proyecto SET eliminado_en = NULL WHERE id = ${proyecto.id}`;
    });
    const { body } = toApiError(error);
    expect(body).toMatchObject({ statusCode: 422, code: 'motivo_requerido' });
    expect(body.message).toBe('Restaurar exige un motivo.');
    expect(body.message).not.toContain('app.nota');
  });

  it('a repeated unique value (PostgreSQL in English): 409 in Spanish that says what is repeated', async () => {
    const error = await failure(ADMIN, async (tx) => {
      const forti = await tx.forti.create({
        data: { nombre: 'Forti HT-25' },
        select: { id: true },
      });
      await tx.red.create({ data: { nombre: 'Red repetida HT-25', forti_id: forti.id } });
      await tx.red.create({ data: { nombre: 'Red repetida HT-25', forti_id: forti.id } });
    });
    const { body } = toApiError(error);
    expect(body).toEqual({
      statusCode: 409,
      code: 'valor_unico_vigente',
      message: 'Ya existe un registro vigente con ese nombre de red.',
    });
    expect(body.message).not.toMatch(LEAKS);
  });

  it('a CHECK of the table (PostgreSQL in English): 422, without the name of the constraint', async () => {
    const error = await failure(ADMIN, async (tx) => {
      const forti = await tx.forti.create({
        data: { nombre: 'Forti HT-25 b' },
        select: { id: true },
      });
      await tx.red.create({
        data: { nombre: 'Red HT-25', forti_id: forti.id, segmento_cidr: 'no-es-un-cidr' },
      });
    });
    const { body } = toApiError(error);
    expect(body).toMatchObject({ statusCode: 422, code: 'rule_violation' });
    expect(body.message).not.toMatch(LEAKS);
  });

  it('a missing mandatory value (NOT NULL): 422 that does not name the column', async () => {
    const error = await failure(ADMIN, async (tx) => {
      await tx.$executeRaw`INSERT INTO red (nombre, forti_id) VALUES (NULL, 1)`;
    });
    const { body } = toApiError(error);
    expect(body).toEqual({
      statusCode: 422,
      code: 'invalid_request',
      message: 'Falta un dato obligatorio.',
    });
  });

  it('a rule of a trigger (Spanish): 422 and the message of the trigger is kept', async () => {
    const error = await failure(ADMIN, async (tx) => {
      const proyecto = await newProyecto(tx, 'Proyecto HT-25 c');
      const servicio = await tx.servicio.create({
        data: { tipo: 'aplicacion', nombre: 'App HT-25 b', proyecto_id: proyecto.id },
      });
      await tx.$executeRaw`UPDATE servicio SET tipo = 'api' WHERE id = ${servicio.id}`;
    });
    expect(toApiError(error).body).toEqual({
      statusCode: 422,
      code: 'rule_violation',
      message: 'El tipo de un servicio no cambia después del alta',
    });
  });

  it('a role without permission: 403 that does not say what was refused', async () => {
    const error = await failure(PROGRAMADOR, async (tx) => {
      await tx.proyecto.findMany(); // without `select`: the programador has no permission on every column
    });
    const { body } = toApiError(error);
    expect(body).toEqual({
      statusCode: 403,
      code: 'forbidden',
      message: 'No tienes permiso para realizar esta acción.',
    });
  });

  it('the history cannot be written by hand: 403, not the text of the trigger', async () => {
    const error = await failure(ADMIN, async (tx) => {
      await tx.$executeRaw`UPDATE historial_cambios SET nota = 'x'`;
    });
    expect(toApiError(error).body).toMatchObject({ statusCode: 403, code: 'forbidden' });
  });

  it('a value that PostgreSQL cannot read: 400', async () => {
    const error = await failure(ADMIN, async (tx) => {
      await tx.$queryRaw`SELECT 'abc'::integer`;
    });
    expect(toApiError(error).body).toEqual({
      statusCode: 400,
      code: 'invalid_request',
      message: 'Uno de los valores no es válido.',
    });
  });
});

describe('a database that cannot be reached, with the REAL error of Prisma', () => {
  it('a closed port: 503 in Spanish, and it is logged', async () => {
    // Nothing listens on port 1, so Prisma fails exactly as when the container of the database is down.
    const closed = new PrismaService({
      get: () => 'postgresql://app_api:x@127.0.0.1:1/inventario',
    } as unknown as ConfigService<never, true>);
    try {
      const error = await new TransactionService(closed)
        .run(ADMIN, async (tx) => tx.$queryRaw`SELECT 1`)
        .then(
          () => undefined,
          (e: unknown) => e,
        );
      expect(error).toBeDefined();
      expect(toApiError(error)).toEqual({
        body: {
          statusCode: 503,
          code: 'unavailable',
          message: 'El servicio no está disponible. Inténtalo en un momento.',
        },
        unexpected: true,
      });
    } finally {
      await closed.$disconnect().catch(() => undefined);
    }
  });
});

describe('errors of the database that cannot be forced in a test, with the shape of the driver', () => {
  it.each([
    ['deadlock', '40P01', 'deadlock detected'],
    ['serialization failure', '40001', 'could not serialize access'],
  ])('%s: 409 try_again', (_name, code, text) => {
    expect(toApiError(driverError(code, text)).body).toMatchObject({
      statusCode: 409,
      code: 'try_again',
    });
  });

  it.each([
    ['connection exception', driverError('08006', 'connection failure')],
    [
      'server shutting down',
      driverError('57P01', 'terminating connection due to administrator command'),
    ],
    [
      'Prisma cannot reach the database',
      Object.assign(new Error('x'), { name: 'PrismaClientInitializationError' }),
    ],
    ['socket refused', Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' })],
  ])('%s: 503, logged', (_name, error) => {
    const mapped = toApiError(error);
    expect(mapped.body).toEqual({
      statusCode: 503,
      code: 'unavailable',
      message: 'El servicio no está disponible. Inténtalo en un momento.',
    });
    expect(mapped.unexpected).toBe(true);
  });

  it('a Prisma "record not found" (P2025): 404', () => {
    expect(toApiError(Object.assign(new Error('x'), { code: 'P2025' })).body).toMatchObject({
      statusCode: 404,
      code: 'not_found',
    });
  });
});

describe('domain errors', () => {
  const STATUS: Record<RegistroConflictKind, number> = {
    dependientes_vigentes: 409,
    padre_eliminado: 409,
    valor_unico_vigente: 409,
    nombre_duplicado: 409,
    version_desactualizada: 409,
    en_uso: 409,
    estado_sin_cambio: 409,
    registro_eliminado: 409,
    registro_vigente: 409,
    motivo_requerido: 422,
    extension_faltante: 422,
    tipo_extension_invalido: 422,
    relacion_invalida: 422,
  };

  it.each(Object.entries(STATUS))('%s -> %s, with its own code and message', (kind, status) => {
    const mapped = toApiError(
      new RegistroConflictError(kind as RegistroConflictKind, 'Mensaje en español.'),
    );
    expect(mapped).toEqual({
      body: { statusCode: status, code: kind, message: 'Mensaje en español.' },
      unexpected: false,
    });
  });

  it('every code of a conflict is a code that the web knows', () => {
    for (const kind of Object.keys(STATUS)) expect(ERROR_CODES).toContain(kind);
  });

  it('a stale version says to reload', () => {
    const mapped = toApiError(
      new RegistroConflictError('version_desactualizada', 'La solicitud cambió, recarga.'),
    );
    expect(mapped.body.message).toBe('La solicitud cambió, recarga.');
  });

  it('a record that does not exist: 404', () => {
    expect(
      toApiError(new RegistroNotFoundError('La solicitud no existe o no se puede modificar.')).body,
    ).toEqual({
      statusCode: 404,
      code: 'not_found',
      message: 'La solicitud no existe o no se puede modificar.',
    });
  });
});

describe('exceptions of Nest', () => {
  it('Nest defaults (English) become Spanish', () => {
    expect(toApiError(new NotFoundException('Cannot GET /api/nada')).body).toEqual({
      statusCode: 404,
      code: 'not_found',
      message: 'No se encontró lo que buscas.',
    });
    expect(toApiError(new ForbiddenException()).body.message).toBe(
      'No tienes permiso para realizar esta acción.',
    );
    expect(toApiError(new UnauthorizedException()).body).toMatchObject({
      statusCode: 401,
      code: 'unauthorized',
    });
  });

  it('a message written by our own code (a guard) is kept', () => {
    expect(
      toApiError(new UnauthorizedException('Tu sesión expiró por inactividad.')).body.message,
    ).toBe('Tu sesión expiró por inactividad.');
  });

  it('the validation of a request (an array of English messages) does not leak them', () => {
    const mapped = toApiError(
      new BadRequestException(['ip must be a string', 'vlan_id must be an integer']),
    );
    expect(mapped.body).toEqual({
      statusCode: 400,
      code: 'invalid_request',
      message: 'Hay datos que no son válidos.',
    });
  });

  it('the health check answer: 503 unavailable', () => {
    expect(toApiError(new ServiceUnavailableException({ status: 'error' })).body).toMatchObject({
      statusCode: 503,
      code: 'unavailable',
    });
  });

  it('a 500 of Nest is an unexpected error', () => {
    const mapped = toApiError(new InternalServerErrorException('detalle interno'));
    expect(mapped.unexpected).toBe(true);
    expect(mapped.body.message).not.toContain('detalle interno');
  });
});

describe('what nobody expected', () => {
  it('shows nothing of the error, only an errorId', () => {
    const mapped = toApiError(new Error('SELECT * FROM usuario failed: password=hunter2'));
    expect(mapped.unexpected).toBe(true);
    expect(mapped.body).toMatchObject({
      statusCode: 500,
      code: 'internal_error',
      message: 'Ocurrió un error inesperado.',
    });
    expect(mapped.body.errorId).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.stringify(mapped.body)).not.toMatch(/hunter2|SELECT|usuario/);
  });

  it('even a value that is not an Error', () => {
    expect(toApiError('texto').body.code).toBe('internal_error');
    expect(toApiError(undefined).body.code).toBe('internal_error');
  });

  it('two failures have different errorId', () => {
    expect(toApiError(new Error('a')).body.errorId).not.toBe(
      toApiError(new Error('a')).body.errorId,
    );
  });
});

describe('every answer is a valid ApiErrorBody', () => {
  it('for all the cases above', () => {
    const samples: unknown[] = [
      new RegistroConflictError('dependientes_vigentes', 'x'),
      new RegistroNotFoundError('x'),
      new ForbiddenException(),
      new Error('boom'),
      driverError('23505', 'duplicate key value violates unique constraint "uq_red_nombre"'),
      driverError('42501', 'permission denied for table proyecto'),
    ];
    for (const sample of samples) expect(isApiErrorBody(toApiError(sample).body)).toBe(true);
  });
});

describe('ApiExceptionFilter', () => {
  function host() {
    const json = vi.fn();
    const status = vi.fn(() => ({ json }));
    const response = { headersSent: false, status };
    const argumentsHost = {
      switchToHttp: () => ({
        getResponse: () => response,
        getRequest: () => ({ method: 'GET', originalUrl: '/api/algo?q=privado' }),
      }),
    } as unknown as ArgumentsHost;
    return { argumentsHost, json, status, response };
  }

  it('answers with the status and the body of the error', () => {
    const { argumentsHost, json, status } = host();
    new ApiExceptionFilter().catch(
      new RegistroConflictError('dependientes_vigentes', 'Tiene servicios.'),
      argumentsHost,
    );
    expect(status).toHaveBeenCalledWith(409);
    expect(json).toHaveBeenCalledWith({
      statusCode: 409,
      code: 'dependientes_vigentes',
      message: 'Tiene servicios.',
    });
  });

  it('writes the unexpected errors to the log with their errorId, and only those', () => {
    const logged = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { argumentsHost, json } = host();
    new ApiExceptionFilter().catch(new Error('boom'), argumentsHost);
    const body = json.mock.calls[0]![0] as { errorId: string };
    expect(logged).toHaveBeenCalledOnce();
    // The record carries the errorId the person sees, and the path without its query string (HT-09.1).
    expect(logged.mock.calls[0]![0]).toBeInstanceOf(Error);
    expect(logged.mock.calls[0]![1]).toMatchObject({
      event: 'unexpected_error',
      errorId: body.errorId,
      method: 'GET',
      path: '/api/algo',
    });

    logged.mockClear();
    new ApiExceptionFilter().catch(new ForbiddenException(), host().argumentsHost);
    expect(logged).not.toHaveBeenCalled();
  });

  it('does not write twice when the answer was already sent', () => {
    const { argumentsHost, status, response } = host();
    response.headersSent = true;
    new ApiExceptionFilter().catch(new ForbiddenException(), argumentsHost);
    expect(status).not.toHaveBeenCalled();
  });
});
