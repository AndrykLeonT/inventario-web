// The generic listing of the inventory (HU-16, D-64): one route, one answer, for every kind of record. The API and the
// table of the screen share what is here, so a column that can be sorted or a filter that exists is written once.

/** The records that have a listing. The ones of H5 (servicio) and H6 (solicitud) are added as they arrive. */
export const ENTIDADES_LISTADO = [
  'red',
  'vlan',
  'ip',
  'host_fisico',
  'servidor_virtual',
  'proyecto',
  'aplicacion',
  'api',
  'base_datos',
] as const;
export type EntidadListado = (typeof ENTIDADES_LISTADO)[number];

export function esEntidadListado(value: unknown): value is EntidadListado {
  return (ENTIDADES_LISTADO as readonly unknown[]).includes(value);
}

/** Rows per page: 12 by default, and the person can choose the others or all of them (D-64). */
export const TAMANOS_PAGINA = [12, 25, 50, 100] as const;
export const TAMANO_TODOS = 'todos';
export const TAMANO_INICIAL = 12;
export type TamanoPagina = (typeof TAMANOS_PAGINA)[number] | typeof TAMANO_TODOS;

/** "Todos" is not unlimited: past this many rows the answer is cut and says so (`truncado`). */
export const TOPE_TODOS = 5000;

/** Activo and Inactivo are the states of a record; Eliminado is `eliminado_en` (D-57, D-86). */
export const ESTADOS_REGISTRO = ['activo', 'inactivo'] as const;
export type EstadoRegistro = (typeof ESTADOS_REGISTRO)[number];

/** What to do with the eliminated ones: hide them (by default), show them with the rest, or show only them. */
export const MODOS_ELIMINADOS = ['ocultar', 'incluir', 'solo'] as const;
export type ModoEliminadosListado = (typeof MODOS_ELIMINADOS)[number];

/** Only the IP: whether an equipment (a virtual server or a physical host) uses it. */
export const DISPONIBILIDADES = ['asignada', 'libre'] as const;
export type Disponibilidad = (typeof DISPONIBILIDADES)[number];
/** The listings that can be filtered by `disponibilidad`. */
export const LISTADOS_CON_DISPONIBILIDAD: readonly EntidadListado[] = ['ip'];

export const DIRECCIONES = ['asc', 'desc'] as const;
export type Direccion = (typeof DIRECCIONES)[number];

/**
 * What each listing can be sorted by and filtered by. Filters are ids of what the row points at (`forti_id`) and are
 * sent in the query with the same name. The first column of `orden` is the one that is used when none is asked.
 */
export const LISTADO_OPCIONES = {
  red: {
    orden: ['nombre', 'forti', 'segmento_cidr', 'vlans', 'estado'],
    filtros: ['forti_id'],
  },
  vlan: {
    orden: ['nombre', 'red', 'forti', 'segmento_cidr', 'ips', 'estado', 'fecha_vencimiento'],
    filtros: ['red_id', 'forti_id'],
  },
  ip: {
    orden: [
      'direccion',
      'vlan',
      'nombre',
      'tipo_asignacion',
      'equipo',
      'estado',
      'fecha_vencimiento',
    ],
    filtros: ['vlan_id', 'tipo_asignacion_id'],
  },
  host_fisico: {
    orden: ['nombre', 'ip', 'ubicacion', 'servidores_virtuales', 'estado'],
    filtros: [],
  },
  servidor_virtual: {
    orden: [
      'nombre',
      'ip',
      'host_fisico',
      'sistema_operativo',
      'cpu',
      'memoria_gb',
      'servicios',
      'estado',
      'fecha_vencimiento',
    ],
    filtros: ['host_fisico_id', 'sistema_operativo_id'],
  },
  proyecto: {
    orden: [
      'nombre',
      'dependencia',
      'area',
      'servicios',
      'solicitudes',
      'estado',
      'fecha_vencimiento',
    ],
    filtros: ['dependencia_id', 'area_id'],
  },
  aplicacion: {
    orden: [
      'nombre',
      'proyecto',
      'tipo_componente',
      'despliegue',
      'criticidad',
      'servidor_virtual',
      'estado',
      'fecha_vencimiento',
    ],
    filtros: [
      'proyecto_id',
      'tipo_componente_id',
      'arquitectura_id',
      'despliegue_id',
      'criticidad_id',
      'servidor_virtual_id',
    ],
  },
  api: {
    orden: [
      'nombre',
      'proyecto',
      'estilo',
      'despliegue',
      'criticidad',
      'servidor_virtual',
      'estado',
      'fecha_vencimiento',
    ],
    filtros: ['proyecto_id', 'estilo_id', 'despliegue_id', 'criticidad_id', 'servidor_virtual_id'],
  },
  base_datos: {
    orden: [
      'nombre',
      'proyecto',
      'motor',
      'version',
      'servidor_virtual',
      'estado_respaldo',
      'estado',
      'fecha_vencimiento',
    ],
    filtros: ['proyecto_id', 'estado_respaldo_id', 'criticidad_id', 'servidor_virtual_id'],
  },
} as const satisfies Record<
  EntidadListado,
  { orden: readonly string[]; filtros: readonly string[] }
>;

/** The question of a listing; whatever is missing takes its default. */
export interface ListadoConsulta {
  /** Searched without regard to capitals, spaces or accents (D-91), in the texts of the row. */
  buscar?: string;
  /** Activo or Inactivo; empty, both. */
  estado?: EstadoRegistro;
  eliminados?: ModoEliminadosListado;
  orden?: string;
  dir?: Direccion;
  pagina?: number;
  tamano?: TamanoPagina;
  /** The filters of the entity (`forti_id`, `red_id`…), by id. */
  filtros?: Record<string, number>;
  /** Only the IP: the ones that an equipment uses, or the free ones. */
  disponibilidad?: Disponibilidad;
  /** Only the records with «campos pendientes»: one of the fields expected of their kind is empty (HU-18). */
  pendientes?: true;
}

/** A row: what the entity says plus the common marks. Dates are text `YYYY-MM-DD`. */
export interface ListadoFila {
  id: number;
  estado: EstadoRegistro;
  /** `true` when the record is eliminated (only if the query asked for them). */
  eliminado: boolean;
  /** What is missing of the expected fields (`cpu`, `ip`…); empty when the record is complete (HU-18). */
  pendientes: string[];
  [columna: string]: string | number | boolean | null | string[];
}

export interface ListadoRespuesta {
  filas: ListadoFila[];
  /** How many rows match, in all the pages ("Mostrando 1–12 de 40"). */
  total: number;
  pagina: number;
  /** The size that was used (the number, or `todos`). */
  tamano: TamanoPagina;
  /** `true` when `todos` was asked and there are more than `TOPE_TODOS` rows: only those came. */
  truncado: boolean;
}
