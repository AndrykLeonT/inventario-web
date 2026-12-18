// The catalogs of the inventory and how they are kept (HT-11, D-71, D-82, D-89, D-90). The list, the groups of the
// side selector and the rules of a name are written here once: the API answers with them and the screen of Catálogos
// (HU-05) reads the same ones.

/** The 13 catalogs. Each one is a table with `id`, `nombre` and `activo`; `area` also has `dependencia_id`. */
export const CATALOGOS = [
  'tipo_componente',
  'arquitectura',
  'estilo_api',
  'despliegue',
  'criticidad',
  'sistema_operativo',
  'version_docker',
  'version_compose',
  'estado_respaldo',
  'tipo_asignacion_ip',
  'forti',
  'dependencia',
  'area',
] as const;
export type Catalogo = (typeof CATALOGOS)[number];

export function esCatalogo(valor: unknown): valor is Catalogo {
  return typeof valor === 'string' && (CATALOGOS as readonly string[]).includes(valor);
}

/** What the person reads in the selector and the heading of each list. */
export const CATALOGO_ETIQUETA: Record<Catalogo, string> = {
  tipo_componente: 'Tipo de componente',
  arquitectura: 'Arquitectura',
  estilo_api: 'Estilo de la API',
  despliegue: 'Despliegue',
  criticidad: 'Criticidad',
  sistema_operativo: 'Sistema operativo',
  version_docker: 'Versión de Docker',
  version_compose: 'Versión de Docker Compose',
  estado_respaldo: 'Estado de respaldo',
  tipo_asignacion_ip: 'Tipo de asignación de IP',
  forti: 'Forti',
  dependencia: 'Dependencias',
  area: 'Áreas',
};

/** Where a value of each catalog is suggested, for the dialog "Agregar valor" ("Se sugerirá al capturar …"). */
export const CATALOGO_SE_USA_EN: Record<Catalogo, string> = {
  tipo_componente: 'aplicaciones',
  arquitectura: 'aplicaciones',
  estilo_api: 'APIs',
  despliegue: 'aplicaciones y APIs',
  criticidad: 'servicios',
  sistema_operativo: 'servidores virtuales',
  version_docker: 'servidores virtuales',
  version_compose: 'servidores virtuales',
  estado_respaldo: 'bases de datos',
  tipo_asignacion_ip: 'direcciones IP',
  forti: 'redes y VLANs',
  dependencia: 'proyectos y solicitudes',
  area: 'proyectos y solicitudes',
};

/** The groups of the side selector (D-71, D-83). */
export const CATALOGO_GRUPOS: readonly {
  id: string;
  etiqueta: string;
  catalogos: readonly Catalogo[];
}[] = [
  {
    id: 'servicios',
    etiqueta: 'Servicios y aplicaciones',
    catalogos: ['tipo_componente', 'arquitectura', 'estilo_api', 'despliegue', 'criticidad'],
  },
  {
    id: 'servidores',
    etiqueta: 'Servidores',
    catalogos: ['sistema_operativo', 'version_docker', 'version_compose', 'estado_respaldo'],
  },
  { id: 'red', etiqueta: 'Red', catalogos: ['tipo_asignacion_ip', 'forti'] },
  { id: 'organizacion', etiqueta: 'Organización', catalogos: ['dependencia', 'area'] },
];

/** The area belongs to a dependencia (D-82). */
export const CATALOGO_CON_DEPENDENCIA: Catalogo = 'area';

/** `nombre` is varchar(150) in every catalog. */
export const CATALOGO_NOMBRE_MAX = 150;

/** The state filter of a list. */
export const ESTADOS_CATALOGO = ['activo', 'inactivo'] as const;
export type EstadoCatalogo = (typeof ESTADOS_CATALOGO)[number];

/** The message of a name that is not valid, or null. The spaces around it do not count. */
export function validarNombreCatalogo(nombre: string): string | null {
  const typed = nombre.trim();
  if (typed === '') return 'Escribe el nombre.';
  if (typed.length > CATALOGO_NOMBRE_MAX) {
    return `El nombre no puede tener más de ${CATALOGO_NOMBRE_MAX} caracteres.`;
  }
  if (/\p{Cc}/u.test(typed)) return 'El nombre tiene caracteres que no son válidos.';
  return null;
}

/** A row of a list of values. */
export interface CatalogoValor {
  id: number;
  nombre: string;
  activo: boolean;
  /** How many records use it (the rows that point at it, eliminated or not). A dependencia counts its areas too. */
  enUso: number;
  /** `enUso` is 0: it can be deleted for real (D-90). */
  eliminable: boolean;
  /** Only the areas: the dependencia they belong to. */
  dependenciaId?: number;
  dependenciaNombre?: string;
  /** Only the dependencias: how many areas they have. */
  areas?: number;
  /** Only the dependencias: how many of their areas are active (the ones that a deactivation turns off). */
  areasActivas?: number;
}

/** A line of the side selector. */
export interface CatalogoResumen {
  catalogo: Catalogo;
  etiqueta: string;
  grupo: string;
  total: number;
}
