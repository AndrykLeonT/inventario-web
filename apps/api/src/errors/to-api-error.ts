// Turns anything that can be thrown while answering a request into the single error of the API (HT-25).
// It is a pure function (no Nest, no HTTP) so that it can be tested with the real errors of PostgreSQL.
//
// Three rules keep it safe:
//  1. Whatever PostgreSQL says in English ("duplicate key value violates...") is replaced by a Spanish
//     sentence: it would name tables and columns. The texts our own triggers raise (db/02) are already
//     clear Spanish and are kept.
//  2. A permission error never says what was refused or where: only "No tienes permiso".
//  3. An unexpected error shows nothing of itself, only an `errorId` that finds it in the log.
import { HttpException } from '@nestjs/common';
import type { ApiErrorBody, ErrorCode } from '@inventario/shared';
import { randomUUID } from 'node:crypto';
import { PasswordChangeRequiredException } from '../auth/password-change-required.exception.js';
import { FieldsException } from './fields.exception.js';
import { InputException } from './input.exception.js';
import { ItemsException } from './items.exception.js';
import {
  RegistroConflictError,
  RegistroNotFoundError,
  UNIQUE_LABEL,
  readDatabaseError,
  type RegistroConflictKind,
} from '../prisma/database-error.js';

export interface MappedError {
  body: ApiErrorBody;
  /** true when nobody expected it: the filter writes it to the log. */
  unexpected: boolean;
}

/** Status of each domain conflict: 409 when the state of the data prevents it, 422 when the request is wrong. */
const CONFLICT_STATUS: Record<RegistroConflictKind, 409 | 422> = {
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

const MESSAGES = {
  badRequest: 'Hay datos que no son válidos.',
  unauthorized: 'Tu sesión no es válida o expiró. Inicia sesión de nuevo.',
  forbidden: 'No tienes permiso para realizar esta acción.',
  notFound: 'No se encontró lo que buscas.',
  tooLarge: 'Los datos enviados son demasiado grandes.',
  notJson: 'El contenido debe enviarse como JSON.',
  tooMany: 'Demasiados intentos. Inténtalo de nuevo más tarde.',
  conflict: 'La acción choca con el estado actual de los datos. Revisa e inténtalo de nuevo.',
  rule: 'La acción no cumple una regla del sistema.',
  unavailable: 'El servicio no está disponible. Inténtalo en un momento.',
  unexpected: 'Ocurrió un error inesperado.',
  tryAgain: 'Otra persona hizo un cambio al mismo tiempo. Inténtalo de nuevo.',
  invalidValue: 'Uno de los valores no es válido.',
  missingValue: 'Falta un dato obligatorio.',
  related: 'Ese registro está relacionado con otros y la acción no es posible.',
} as const;

/** Phrases that Nest and PostgreSQL write in English: they are never shown to the person. */
const NEST_DEFAULTS = new Set([
  'Bad Request',
  'Unauthorized',
  'Forbidden',
  'Not Found',
  'Conflict',
  'Unprocessable Entity',
  'Service Unavailable',
  'Internal Server Error',
]);
const NEST_ROUTE_NOT_FOUND = /^Cannot (GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) /;
const POSTGRES_ENGLISH =
  /(violates|duplicate key value|null value in column|invalid input syntax|value too long|out of range|division by zero)/i;

function body(
  statusCode: number,
  code: ErrorCode,
  message: string,
  extra: Partial<ApiErrorBody> = {},
): ApiErrorBody {
  return { statusCode, code, message, ...extra };
}

function unexpected(): MappedError {
  return {
    body: body(500, 'internal_error', MESSAGES.unexpected, { errorId: randomUUID() }),
    unexpected: true,
  };
}

function fromHttpException(exception: HttpException): MappedError {
  const status = exception.getStatus();
  const response = exception.getResponse();
  const given =
    typeof response === 'string'
      ? response
      : typeof (response as { message?: unknown }).message === 'string'
        ? (response as { message: string }).message
        : undefined;
  // A message written by our own code (a guard) is Spanish and is kept; Nest's defaults are not.
  // The exception: the parser of the body and Nest write their 400, 413 and 415 in English ("Unexpected token...",
  // "request entity too large"); those never reach the person. Our own 400 is `InputException`.
  const custom =
    given &&
    !NEST_DEFAULTS.has(given) &&
    !NEST_ROUTE_NOT_FOUND.test(given) &&
    ![400, 413, 415].includes(status)
      ? given
      : undefined;

  if (status >= 500 && status !== 503) return unexpected();
  const table: Record<number, [ErrorCode, string]> = {
    400: ['invalid_request', MESSAGES.badRequest],
    401: ['unauthorized', MESSAGES.unauthorized],
    403: ['forbidden', MESSAGES.forbidden],
    404: ['not_found', MESSAGES.notFound],
    413: ['invalid_request', MESSAGES.tooLarge],
    415: ['invalid_request', MESSAGES.notJson],
    429: ['too_many_requests', MESSAGES.tooMany],
    409: ['rule_violation', MESSAGES.conflict],
    422: ['rule_violation', MESSAGES.rule],
    503: ['unavailable', MESSAGES.unavailable],
  };
  const [code, fallback] = table[status] ?? ['invalid_request', MESSAGES.badRequest];
  return { body: body(status, code, custom ?? fallback), unexpected: false };
}

/** An error that PostgreSQL (or one of our triggers) raised, by its SQLSTATE. Undefined if it is not one. */
function fromDatabase(exception: unknown): MappedError | undefined {
  const { code, message, constraint } = readDatabaseError(exception);
  if (!code) return undefined;
  const native = POSTGRES_ENGLISH.test(message);
  const ok = (status: number, errorCode: ErrorCode, text: string): MappedError => ({
    body: body(status, errorCode, text),
    unexpected: false,
  });

  if (code === '42501') return ok(403, 'forbidden', MESSAGES.forbidden);
  if (code === '23503') {
    if (message.startsWith('No se puede eliminar'))
      return ok(409, 'dependientes_vigentes', message);
    if (message.startsWith('No se puede restaurar')) return ok(409, 'padre_eliminado', message);
    return ok(409, 'rule_violation', native ? MESSAGES.related : message);
  }
  if (code === '23505') {
    if (native) {
      const label = constraint ? UNIQUE_LABEL[constraint] : undefined;
      return ok(
        409,
        'valor_unico_vigente',
        `Ya existe un registro vigente con ${label ?? 'ese valor'}.`,
      );
    }
    return ok(409, 'rule_violation', message);
  }
  if (code === '23514') return ok(422, 'rule_violation', native ? MESSAGES.rule : message);
  if (code === '23502') {
    if (/motivo/i.test(message)) return ok(422, 'motivo_requerido', 'Restaurar exige un motivo.');
    return ok(422, 'invalid_request', MESSAGES.missingValue);
  }
  if (code.startsWith('22')) return ok(400, 'invalid_request', MESSAGES.invalidValue);
  if (code === '40001' || code === '40P01') return ok(409, 'try_again', MESSAGES.tryAgain);
  if (code.startsWith('08') || ['57P01', '57P02', '57P03', '53300'].includes(code)) {
    return { ...ok(503, 'unavailable', MESSAGES.unavailable), unexpected: true };
  }
  return undefined;
}

/** The database cannot be reached (Prisma's connection errors and the sockets underneath). */
function isConnectionFailure(exception: unknown): boolean {
  const error = exception as
    { name?: unknown; code?: unknown; cause?: { code?: unknown } } | undefined;
  const codes = [
    'ECONNREFUSED',
    'ECONNRESET',
    'ETIMEDOUT',
    'EAI_AGAIN',
    'P1001',
    'P1002',
    'P1008',
    'P1017',
  ];
  return (
    error?.name === 'PrismaClientInitializationError' ||
    codes.includes(String(error?.code)) ||
    codes.includes(String(error?.cause?.code))
  );
}

export function toApiError(exception: unknown): MappedError {
  if (exception instanceof RegistroConflictError) {
    return {
      body: body(CONFLICT_STATUS[exception.kind], exception.kind, exception.message),
      unexpected: false,
    };
  }
  if (exception instanceof RegistroNotFoundError) {
    return { body: body(404, 'not_found', exception.message), unexpected: false };
  }
  if (exception instanceof PasswordChangeRequiredException) {
    return {
      body: body(403, 'password_change_required', exception.message),
      unexpected: false,
    };
  }
  if (exception instanceof ItemsException) {
    return {
      body: body(exception.getStatus(), exception.code, exception.message, {
        items: exception.items,
      }),
      unexpected: false,
    };
  }
  if (exception instanceof FieldsException) {
    return {
      body: body(exception.getStatus(), exception.code, exception.message, {
        fields: exception.fields,
      }),
      unexpected: false,
    };
  }
  if (exception instanceof InputException) {
    return { body: body(400, 'invalid_request', exception.message), unexpected: false };
  }
  if (exception instanceof HttpException) return fromHttpException(exception);
  if ((exception as { code?: unknown } | undefined)?.code === 'P2025') {
    return {
      body: body(404, 'not_found', 'El registro no existe o no está en el estado esperado.'),
      unexpected: false,
    };
  }
  if (isConnectionFailure(exception)) {
    return { body: body(503, 'unavailable', MESSAGES.unavailable), unexpected: true };
  }
  return fromDatabase(exception) ?? unexpected();
}
