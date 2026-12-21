// Suggestions of the datalists and the warning of "a similar one already exists" (HT-07, D-41, D-90, D-91). The list
// of what can be asked, and which role may ask for which, is written here once: the API answers with it and the
// datalist component (HU-06) will use the same list. The database still decides what each role may READ (D-97).
import type { Rol } from './roles.js';

/** Everything that can be searched. Each one has a name with a unique index in the database. */
export const ENTIDADES_SUGERENCIA = [
  'proyecto',
  'dependencia',
  'area',
  'forti',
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
  'red',
  'vlan',
  'host_fisico',
  'servidor_virtual',
  // The IP that a host físico can still take: free and of the type host físico (HU-09). Not a record to create.
  'ip_para_host',
  // The same for a servidor virtual (HU-10).
  'ip_para_servidor_virtual',
  // The servicios that a servicio can consume (aplicaciones and APIs) and query (bases de datos), written
  // «Nombre · Proyecto» (HU-14). Choices, not names to create.
  'servicio_consumible',
  'base_datos',
  // Free text with suggestions (sugerencias_texto() of the database, the only door of the programador to them).
  'lenguaje_framework',
  'motor',
] as const;
export type EntidadSugerencia = (typeof ENTIDADES_SUGERENCIA)[number];

/** What the programador may ask for (D-90: the names of all the projects; the rest of its solicitud form). */
const DEL_PROGRAMADOR: readonly EntidadSugerencia[] = [
  'proyecto',
  'dependencia',
  'area',
  'lenguaje_framework',
  'motor',
];

export function entidadDisponiblePara(rol: Rol, entidad: EntidadSugerencia): boolean {
  return rol === 'programador' ? DEL_PROGRAMADOR.includes(entidad) : true;
}

/** An area belongs to a dependencia: it is searched inside the one chosen. */
export const ENTIDAD_CON_DEPENDENCIA: EntidadSugerencia = 'area';

export function esEntidadSugerencia(value: unknown): value is EntidadSugerencia {
  return (ENTIDADES_SUGERENCIA as readonly unknown[]).includes(value);
}

export const SUGERENCIA_LIMITE = { porOmision: 8, maximo: 20 } as const;
/** Longest text that is searched. */
export const BUSQUEDA_MAX = 100;
/** A text shorter than this (once normalized) is never "similar" to another: "ab" is inside half the names. */
export const PARECIDO_MINIMO = 4;
/** How many similar records the warning shows. */
export const PARECIDO_MAXIMO = 3;

export const MENSAJE_SUGERENCIAS_SIN_ACCESO = 'No tienes acceso a esas sugerencias.';

/** A value that exists. `id` is null for the free texts (they are not records). `activo` only where there is one. */
export interface Sugerencia {
  id: number | null;
  valor: string;
  activo?: boolean;
}

export interface Parecido {
  /** The record that is the same once normalized (the database would not accept another one), or null. */
  exacto: Sugerencia | null;
  /** Others that contain what was written, or are contained in it. Never includes `exacto`. */
  similares: Sugerencia[];
}

/**
 * The same normalization of `normalizar_texto()` of the database: lowercase, no accents, no spaces, hyphens or
 * underscores. It only serves to sort and to compare texts that the database already returned; the database is who
 * decides what is a duplicate.
 */
export function normalizarTexto(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
}

/** How each entity is called in a sentence ("Ya existe un proyecto parecido"): its name and its grammatical gender. */
export const ENTIDAD_NOMBRE: Record<
  EntidadSugerencia,
  { nombre: string; genero: 'masculino' | 'femenino' }
> = {
  proyecto: { nombre: 'proyecto', genero: 'masculino' },
  dependencia: { nombre: 'dependencia', genero: 'femenino' },
  area: { nombre: 'área', genero: 'femenino' },
  forti: { nombre: 'forti', genero: 'masculino' },
  tipo_componente: { nombre: 'tipo de componente', genero: 'masculino' },
  arquitectura: { nombre: 'arquitectura', genero: 'femenino' },
  estilo_api: { nombre: 'estilo de la API', genero: 'masculino' },
  despliegue: { nombre: 'despliegue', genero: 'masculino' },
  criticidad: { nombre: 'criticidad', genero: 'femenino' },
  sistema_operativo: { nombre: 'sistema operativo', genero: 'masculino' },
  version_docker: { nombre: 'versión de Docker', genero: 'femenino' },
  version_compose: { nombre: 'versión de Docker Compose', genero: 'femenino' },
  estado_respaldo: { nombre: 'estado de respaldo', genero: 'masculino' },
  tipo_asignacion_ip: { nombre: 'tipo de asignación de IP', genero: 'masculino' },
  red: { nombre: 'red', genero: 'femenino' },
  vlan: { nombre: 'VLAN', genero: 'femenino' },
  host_fisico: { nombre: 'host físico', genero: 'masculino' },
  servidor_virtual: { nombre: 'servidor virtual', genero: 'masculino' },
  ip_para_host: { nombre: 'IP libre', genero: 'femenino' },
  ip_para_servidor_virtual: { nombre: 'IP libre', genero: 'femenino' },
  servicio_consumible: { nombre: 'servicio', genero: 'masculino' },
  base_datos: { nombre: 'base de datos', genero: 'femenino' },
  lenguaje_framework: { nombre: 'lenguaje o framework', genero: 'masculino' },
  motor: { nombre: 'motor', genero: 'masculino' },
};

/** A line of the warning "ya existe uno parecido": what it says and which record it is about. */
export interface AvisoParecido {
  texto: string;
  existente: Sugerencia;
}

/**
 * The lines of the warning for what the API found: the one that is the same first ("Ya existe un proyecto con ese
 * nombre"), then the similar ones ("Ya existe un proyecto parecido"). Empty when nothing was found.
 */
export function avisosParecido(entidad: EntidadSugerencia, parecido: Parecido): AvisoParecido[] {
  const { nombre, genero } = ENTIDAD_NOMBRE[entidad];
  const femenino = genero === 'femenino';
  // A feminine noun that starts with a stressed "á" takes "un": "un área".
  const un = femenino && !nombre.startsWith('á') ? 'una' : 'un';
  const parecidoText = femenino ? 'parecida' : 'parecido';
  const avisos: AvisoParecido[] = [];
  if (parecido.exacto) {
    avisos.push({
      texto: `Ya existe ${un} ${nombre} con ese nombre: «${parecido.exacto.valor}».`,
      existente: parecido.exacto,
    });
  }
  for (const similar of parecido.similares) {
    avisos.push({
      texto: `Ya existe ${un} ${nombre} ${parecidoText}: «${similar.valor}».`,
      existente: similar,
    });
  }
  return avisos;
}
