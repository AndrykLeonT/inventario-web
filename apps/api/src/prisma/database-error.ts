// What PostgreSQL really said when a statement failed, and the domain errors that logical deletion needs
// (HT-06). The `message` of a Prisma error only says "User was denied access on the database" or similar; the
// SQLSTATE and the text of the triggers and constraints (db/02, in Spanish) are in
// `meta.driverAdapterError.cause`.
//
// These errors carry no HTTP status or response format: src/errors/to-api-error.ts (HT-25) maps `kind` to the
// single error of the API.

export interface DatabaseErrorDetail {
  /** SQLSTATE (for example 23503, 23505, 42501). */
  code?: string;
  message: string;
  /** Name of the violated constraint or unique index, when the message names one. */
  constraint?: string;
}

interface DriverCause {
  originalCode?: unknown;
  originalMessage?: unknown;
  constraint?: unknown;
}

const CONSTRAINT_IN_MESSAGE = /constraint "([^"]+)"/;

/** The error of a statement rejected by the database, as { code, message, constraint }. */
export function readDatabaseError(error: unknown): DatabaseErrorDetail {
  // A failed statement carries it in meta.driverAdapterError.cause. A failed COMMIT (a deferred trigger, such as
  // "servicio without extension") arrives as the DriverAdapterError itself, with the same cause in `cause`.
  const failed = error as
    { meta?: { driverAdapterError?: { cause?: DriverCause } }; cause?: DriverCause } | undefined;
  const cause = failed?.meta?.driverAdapterError?.cause ?? failed?.cause;
  if (cause && typeof cause.originalMessage === 'string') {
    const index = (cause.constraint as { index?: unknown } | undefined)?.index;
    const constraint =
      typeof index === 'string' ? index : CONSTRAINT_IN_MESSAGE.exec(cause.originalMessage)?.[1];
    return {
      code: typeof cause.originalCode === 'string' ? cause.originalCode : undefined,
      message: cause.originalMessage,
      constraint,
    };
  }
  return { message: error instanceof Error ? error.message : String(error) };
}

export type RegistroConflictKind =
  /** Deleting: the record still has current dependents (VM with services, project with services...). */
  | 'dependientes_vigentes'
  /** Restoring: its parent (project, VM, host, VLAN, network, database) is deleted; restore that first. */
  | 'padre_eliminado'
  /** Restoring: another current record already has the same unique value (the same IP, the same name). */
  | 'valor_unico_vigente'
  /** Restoring needs a reason. */
  | 'motivo_requerido'
  /** Creating a servicio: another current one of the same type and project already has that name. */
  | 'nombre_duplicado'
  /** A servicio was saved without its extension row (aplicacion, api or base_datos). */
  | 'extension_faltante'
  /** The extension row belongs to a servicio of another type. */
  | 'tipo_extension_invalido'
  /** A servicio_relacion the rules do not allow (a database as origin, to itself, repeated). */
  | 'relacion_invalida'
  /** Editing a solicitud with a version that is no longer the current one: someone saved first (HT-19). */
  | 'version_desactualizada'
  /** Deleting a value of a catalog that records still use (HT-11, D-90): it can only be deactivated. */
  | 'en_uso'
  /** Activating or inactivating a record that already has that state (HU-45, D-130). */
  | 'estado_sin_cambio'
  /** Changing the state of a record that is deleted (HU-45, D-130), or deleting it again (HU-15). */
  | 'registro_eliminado'
  /** Restoring a record that is not deleted (HU-15). */
  | 'registro_vigente';

export class RegistroConflictError extends Error {
  constructor(
    readonly kind: RegistroConflictKind,
    message: string,
    readonly constraint?: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'RegistroConflictError';
  }
}

export class RegistroNotFoundError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'RegistroNotFoundError';
  }
}

/** What a unique index protects, to say it in the message ("Ya existe un registro vigente con ..."). */
export const UNIQUE_LABEL: Record<string, string> = {
  uq_red_nombre: 'ese nombre de red',
  uq_vlan_nombre: 'ese nombre de VLAN',
  uq_ip_direccion: 'esa dirección IP',
  uq_host_fisico_nombre: 'ese nombre de host físico',
  uq_servidor_virtual_nombre: 'ese nombre de servidor virtual',
  uq_proyecto_nombre: 'ese nombre de proyecto',
  uq_servicio_nombre: 'ese nombre, tipo y proyecto',
  uq_usuario_usuario: 'ese nombre de usuario',
};

/**
 * Turns a database error into a domain error when it is one of those logical deletion produces; any other
 * error comes back unchanged (permission denied, connection lost...), so it is never hidden.
 * Use it as `throw translateDatabaseError(error)`.
 */
export function translateDatabaseError(error: unknown): unknown {
  if ((error as { code?: unknown } | undefined)?.code === 'P2025') {
    return new RegistroNotFoundError('El registro no existe o no está en el estado esperado.', {
      cause: error,
    });
  }
  const { code, message, constraint } = readDatabaseError(error);
  const options = { cause: error };
  if (code === '23503' && message.startsWith('No se puede eliminar')) {
    return new RegistroConflictError('dependientes_vigentes', message, undefined, options);
  }
  if (code === '23503' && message.startsWith('No se puede restaurar')) {
    return new RegistroConflictError('padre_eliminado', message, undefined, options);
  }
  if (code === '23505' && constraint?.startsWith('uq_')) {
    const label = UNIQUE_LABEL[constraint] ?? 'ese valor';
    return new RegistroConflictError(
      'valor_unico_vigente',
      `No se puede restaurar: ya existe un registro vigente con ${label}.`,
      constraint,
      options,
    );
  }
  if (code === '23502' && /motivo/i.test(message)) {
    return new RegistroConflictError('motivo_requerido', message, undefined, options);
  }
  return error;
}

/**
 * Same idea as `translateDatabaseError`, for creating a servicio with its extension and for its relations
 * (HT-17, D-80, D-95). It is a separate function because the same SQLSTATE means something else here: a
 * unique index on creation is a repeated name, not a restore that cannot come back.
 * The database texts (db/02, section 7) are already clear, so they are kept; any other error comes back
 * unchanged. The deferred check "servicio without extension" fires at COMMIT, and the error that reaches
 * here from there has the same shape.
 */
export function translateServicioError(error: unknown): unknown {
  const { code, message, constraint } = readDatabaseError(error);
  const options = { cause: error };
  if (code === '23514' && message.includes('no tiene su fila de extensión')) {
    return new RegistroConflictError('extension_faltante', message, undefined, options);
  }
  if (code === '23514' && /^El servicio \d+ es de tipo /.test(message)) {
    return new RegistroConflictError('tipo_extension_invalido', message, undefined, options);
  }
  if (code === '23514' && message.includes('solo es consultada')) {
    return new RegistroConflictError('relacion_invalida', message, undefined, options);
  }
  if (code === '23514' && constraint === 'ck_servicio_relacion_distintos') {
    return new RegistroConflictError(
      'relacion_invalida',
      'Un servicio no puede relacionarse consigo mismo.',
      constraint,
      options,
    );
  }
  if (code === '23505' && constraint === 'uq_servicio_relacion') {
    return new RegistroConflictError(
      'relacion_invalida',
      'Esa relación entre servicios ya existe.',
      constraint,
      options,
    );
  }
  if (code === '23505' && constraint === 'uq_servicio_nombre') {
    return new RegistroConflictError(
      'nombre_duplicado',
      'Ya existe un servicio vigente con ese nombre, tipo y proyecto.',
      constraint,
      options,
    );
  }
  return error;
}

/** What a name that is already taken says, by the unique index that protects it (HU-07). */
const ALTA_DUPLICATE: Record<string, string> = {
  uq_red_nombre: 'Ya existe una red vigente con ese nombre.',
  uq_vlan_nombre: 'Ya existe una VLAN vigente con ese nombre.',
  uq_forti_nombre: 'Ya existe un forti con ese nombre.',
  uq_tipo_asignacion_ip_nombre: 'Ya existe un tipo de asignación con ese nombre.',
  uq_ip_direccion: 'Ya existe una IP vigente con esa dirección.',
  uq_host_fisico_nombre: 'Ya existe un host físico vigente con ese nombre.',
  // One IP in one host (db/01): two saves at the same time that choose the same IP
  host_fisico_ip_id_key: 'Esa IP ya está asignada a otro host físico.',
  uq_proyecto_nombre: 'Ya existe un proyecto vigente con ese nombre.',
  uq_dependencia_nombre: 'Ya existe una dependencia con ese nombre.',
  uq_area_nombre: 'Ya existe un área con ese nombre en esa dependencia.',
  uq_servidor_virtual_nombre: 'Ya existe un servidor virtual vigente con ese nombre.',
  uq_servicio_nombre: 'Ya existe un servicio vigente con ese nombre en ese proyecto.',
  uq_criticidad_nombre: 'Ya existe una criticidad con ese nombre.',
  uq_despliegue_nombre: 'Ya existe un despliegue con ese nombre.',
  uq_tipo_componente_nombre: 'Ya existe un tipo de componente con ese nombre.',
  uq_arquitectura_nombre: 'Ya existe una arquitectura con ese nombre.',
  uq_estilo_api_nombre: 'Ya existe un estilo de la API con ese nombre.',
  uq_estado_respaldo_nombre: 'Ya existe un estado de respaldo con ese nombre.',
  servidor_virtual_ip_id_key: 'Esa IP ya está asignada a otro servidor virtual.',
  uq_sistema_operativo_nombre: 'Ya existe un sistema operativo con ese nombre.',
  uq_version_docker_nombre: 'Ya existe una versión de Docker con ese nombre.',
  uq_version_compose_nombre: 'Ya existe una versión de Docker Compose con ese nombre.',
};

/**
 * Same idea as `translateServicioError`, for the alta of a red, a VLAN or an IP (HU-07, HU-08, D-121, D-122): a unique index on creation is
 * a repeated name. Any other error comes back unchanged, so it is never hidden.
 */
export function translateAltaError(error: unknown): unknown {
  const detail = readDatabaseError(error);
  const { code, constraint } = detail;
  const message = constraint === undefined ? undefined : ALTA_DUPLICATE[constraint];
  if (code === '23505' && message !== undefined) {
    return new RegistroConflictError('nombre_duplicado', message, constraint, { cause: error });
  }
  // `validar_ip_equipo()` (db/02): the IP is already in the other kind of equipment (or the host, if it came second)
  if (
    code === '23505' &&
    /^Esa IP ya está asignada a un (host físico|servidor virtual)$/.test(detail.message)
  ) {
    return new RegistroConflictError('nombre_duplicado', `${detail.message}.`, 'ip_en_equipo', {
      cause: error,
    });
  }
  return error;
}
