// The single shape of every error the API answers (HT-25). The API builds it and the web reads it, so both
// import the same type. `code` is stable and in English (for programs); `message` is in Spanish and is what
// the person reads.

/** What the interface can tell apart. A screen decides what to do by `code`, never by the text of `message`. */
export const ERROR_CODES = [
  // Request
  'invalid_request', // 400: a value is not valid (HT-24 fills `fields`)
  'unauthorized', // 401: no valid session (HT-04)
  'forbidden', // 403: the role cannot do this
  'password_change_required', // 403: the initial or temporary password must be changed first (HU-04)
  'not_found', // 404
  'too_many_requests', // 429: too many failed sign ins from one address (HT-24)
  // Business rules (409 / 422)
  'dependientes_vigentes',
  'padre_eliminado',
  'valor_unico_vigente',
  'motivo_requerido',
  'nombre_duplicado',
  'extension_faltante',
  'tipo_extension_invalido',
  'relacion_invalida',
  'version_desactualizada',
  'estado_sin_cambio', // the record already has the state that was asked (HU-45)
  'registro_eliminado', // the record is deleted: it has to be restored first (HU-45)
  'registro_vigente', // restoring a record that is not deleted (HU-15)
  'en_uso', // deleting a value of a catalog that records still use (HT-11, D-90)
  'rule_violation', // a rule of the database without a more specific code (message already in Spanish)
  'try_again', // 409: serialization failure or deadlock; repeating the action works
  // Server
  'unavailable', // 503: the database does not answer
  'internal_error', // 500: unexpected; only `errorId` is shown
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/** A line of the list of a blocking dialog ("Portal de becas · Aplicación"). */
export interface ErrorItem {
  label: string;
  /** Right-hand text, such as the type of the record. */
  detail?: string;
  /** Where the person can go to fix it. */
  href?: string;
}

export interface ApiErrorBody {
  statusCode: number;
  code: ErrorCode;
  /** Spanish, ready to show. Never carries table or column names. */
  message: string;
  /** Message per field of a form. */
  fields?: Record<string, string>;
  /** List for the blocking dialog (dependents, missing elements). */
  items?: ErrorItem[];
  /** Only for `internal_error`: lets someone find it in the log. */
  errorId?: string;
}

/** Whether a parsed JSON is the error of the API (the proxy or a crash can answer anything else). */
export function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== 'object' || value === null) return false;
  const body = value as Record<string, unknown>;
  return (
    typeof body.statusCode === 'number' &&
    typeof body.message === 'string' &&
    typeof body.code === 'string' &&
    (ERROR_CODES as readonly string[]).includes(body.code)
  );
}
