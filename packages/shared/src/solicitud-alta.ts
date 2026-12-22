// The general data of a new solicitud (HU-20, D-133): what the programador captures in the first step, the limits of
// db/01 and the messages of each field. The web validates with this and the API of the alta (HU-21.1) will too.
import {
  LENGUAJE_FRAMEWORK_MAX,
  MOTOR_MAX,
  NOMBRE_REGISTRO_MAX,
  NOTAS_MAX,
  PUERTO_MAX,
  USUARIO_BD_MAX,
  VERSION_TEXTO_MAX,
} from './altas.js';
import { isDateOnly, isValidVencimiento } from './fechas.js';

export const NUM_OFICIO_MAX = 50;
/** Dependencia, área, responsable and the name of a new proyecto. */
export const SOLICITUD_TEXTO_MAX = 150;
export const COMENTARIOS_MAX = 2000;

/**
 * A value that the programador chose among the existing ones (`id`) or wrote because it does not exist (`texto`). The
 * programador never adds to a catalog (D-87): the text stays in the solicitud and the DBA decides.
 */
export type ValorSolicitado = { id: number } | { texto: string };

export interface DatosGeneralesSolicitud {
  numOficio: string;
  /** `YYYY-MM-DD`. */
  fechaOficio?: string;
  dependencia: ValorSolicitado;
  /** An existing área only goes with an existing dependencia. */
  area?: ValorSolicitado;
  responsable: string;
  proyecto: ValorSolicitado;
  comentarios?: string;
}

export type CampoDatosGenerales = keyof DatosGeneralesSolicitud;
export type ErroresDatosGenerales = Partial<Record<CampoDatosGenerales, string>>;

function validarTexto(texto: string, falta: string, maximo: number): string | undefined {
  const limpio = texto.trim();
  if (limpio === '') return falta;
  if (limpio.length > maximo) return `Escribe como máximo ${maximo} caracteres.`;
  return undefined;
}

function validarValor(valor: ValorSolicitado, falta: string): string | undefined {
  return 'id' in valor ? undefined : validarTexto(valor.texto, falta, SOLICITUD_TEXTO_MAX);
}

/** The message of each field that is not right; an empty object when everything is. */
export function validarDatosGenerales(datos: DatosGeneralesSolicitud): ErroresDatosGenerales {
  const errores: ErroresDatosGenerales = {};
  const anotar = (campo: CampoDatosGenerales, mensaje: string | undefined) => {
    if (mensaje !== undefined) errores[campo] = mensaje;
  };

  anotar(
    'numOficio',
    validarTexto(datos.numOficio, 'Escribe el número de oficio.', NUM_OFICIO_MAX),
  );
  if (datos.fechaOficio !== undefined && !isDateOnly(datos.fechaOficio)) {
    errores.fechaOficio = 'Escribe una fecha válida.';
  }
  anotar('dependencia', validarValor(datos.dependencia, 'Elige o escribe una dependencia.'));
  if (datos.area !== undefined) {
    if ('id' in datos.area && !('id' in datos.dependencia)) {
      errores.area = 'Ese área no es de la dependencia que escribiste.';
    } else {
      anotar('area', validarValor(datos.area, 'Elige o escribe un área.'));
    }
  }
  anotar(
    'responsable',
    validarTexto(datos.responsable, 'Escribe el nombre del responsable.', SOLICITUD_TEXTO_MAX),
  );
  anotar('proyecto', validarValor(datos.proyecto, 'Elige o escribe un proyecto.'));
  if ((datos.comentarios?.trim().length ?? 0) > COMENTARIOS_MAX) {
    errores.comentarios = `Escribe como máximo ${COMENTARIOS_MAX} caracteres.`;
  }
  return errores;
}

// ---- the tarjetas (HU-21.1, D-134): one per servicio that is asked. Only the name is required; what else is
// captured goes to `datos_solicitados` and the DBA completes it when creating the servicio.

export const TIPOS_TARJETA = ['aplicacion', 'api', 'base_datos'] as const;
export type TipoTarjeta = (typeof TIPOS_TARJETA)[number];

interface TarjetaComun {
  nombre: string;
  /** `YYYY-MM-DD`, at least tomorrow; without it, indefinite (D-92). */
  fechaVencimiento?: string;
  notas?: string;
}

export interface AplicacionSolicitada extends TarjetaComun {
  tipo: 'aplicacion';
  tipoComponenteId?: number;
  arquitecturaId?: number;
  despliegueId?: number;
  criticidadId?: number;
  lenguajeFramework?: string;
  versionLenguaje?: string;
}

export interface ApiSolicitada extends TarjetaComun {
  tipo: 'api';
  estiloId?: number;
  versionApi?: string;
  lenguajeFramework?: string;
  versionLenguaje?: string;
}

export interface BaseDatosSolicitada extends TarjetaComun {
  tipo: 'base_datos';
  motor?: string;
  version?: string;
  usuarioBd?: string;
  puerto?: string;
  /** The programador left the rest of the configuration to the DBA (D-65). */
  restoACargoDelDba?: boolean;
}

export type TarjetaSolicitada = AplicacionSolicitada | ApiSolicitada | BaseDatosSolicitada;

export interface NuevaSolicitud {
  /** A UUID that the web makes once per capture: sending it again answers with the same solicitud (D-136). */
  claveEnvio: string;
  datosGenerales: DatosGeneralesSolicitud;
  tarjetas: TarjetaSolicitada[];
}

/** What the API answers when the solicitud was saved. */
export interface SolicitudCreada {
  id: number;
  folio: string;
  /** It had already been received with the same key: nothing was saved this time. */
  yaExistia: boolean;
}

export const MENSAJE_SIN_TARJETAS = 'Agrega al menos un servicio.';

/** The longest of each free text of a tarjeta. */
export const TARJETA_TEXTO_MAX = {
  notas: NOTAS_MAX,
  lenguajeFramework: LENGUAJE_FRAMEWORK_MAX,
  versionLenguaje: VERSION_TEXTO_MAX,
  versionApi: VERSION_TEXTO_MAX,
  motor: MOTOR_MAX,
  version: VERSION_TEXTO_MAX,
  usuarioBd: USUARIO_BD_MAX,
  puerto: PUERTO_MAX,
} as const;

export type CampoTextoTarjeta = keyof typeof TARJETA_TEXTO_MAX;

/** The message of each field of a tarjeta that is not right. */
export function validarTarjeta(
  tarjeta: TarjetaSolicitada,
  ahora: Date = new Date(),
  /** The date that is already saved: keeping it is not asked to be after today again (HU-24). */
  fechaGuardada?: string,
): Record<string, string> {
  const errores: Record<string, string> = {};
  const nombre = validarTexto(
    tarjeta.nombre,
    'Escribe el nombre del servicio.',
    NOMBRE_REGISTRO_MAX,
  );
  if (nombre !== undefined) errores['nombre'] = nombre;
  if (
    tarjeta.fechaVencimiento !== undefined &&
    tarjeta.fechaVencimiento !== fechaGuardada &&
    !isValidVencimiento(tarjeta.fechaVencimiento, ahora)
  ) {
    errores['fechaVencimiento'] = 'Elige una fecha posterior a hoy.';
  }
  const textos = tarjeta as unknown as Partial<Record<CampoTextoTarjeta, string>>;
  for (const [campo, maximo] of Object.entries(TARJETA_TEXTO_MAX)) {
    if ((textos[campo as CampoTextoTarjeta]?.length ?? 0) > maximo) {
      errores[campo] = `Escribe como máximo ${maximo} caracteres.`;
    }
  }
  return errores;
}

// ---- the catalogs of the tarjetas (HU-21.2, D-135): the active values that the programador chooses from

export interface ValorSeleccionable {
  id: number;
  nombre: string;
}

export interface CatalogosSolicitud {
  tipoComponente: ValorSeleccionable[];
  arquitectura: ValorSeleccionable[];
  despliegue: ValorSeleccionable[];
  criticidad: ValorSeleccionable[];
  estiloApi: ValorSeleccionable[];
}
