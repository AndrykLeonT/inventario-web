// What can be searched in the datalists, and how (HT-07, D-91). Every table, column and normalizing function comes
// from the constants of this file, never from what the browser sends: the entity is checked against a closed list
// first. It is the ONLY place that writes identifiers into a query with `Prisma.raw` (test/code-safety.spec.ts keeps
// it that way), and test/sugerencias-fuentes.spec.ts compares this registry with the real database: that each table
// and column exist and that the normalizing function is the one of the unique index of the table, so "exact" means
// what the database would reject when saving.
import {
  PARECIDO_MAXIMO,
  PARECIDO_MINIMO,
  type EntidadSugerencia,
  type Sugerencia,
} from '@inventario/shared';
import { Prisma } from '../generated/prisma/client.js';

export type Normalizador = 'texto' | 'nombre';

export interface Fuente {
  tabla: string;
  columna: string;
  /** The function of the unique index of the table: normalizar_texto (strict) or normalizar_nombre (soft). */
  normalizador: Normalizador;
  /** Registers that are deleted logically (`eliminado_en`) do not exist for the search. */
  conEliminado: boolean;
  /** Catalog values and dependencias can be inactive: they are not suggested, but they do count as "existing". */
  conActivo: boolean;
  /** The records are searched inside one dependencia (the areas). */
  porDependencia: boolean;
  /**
   * A fixed condition of the source (alias `t`): the records that can be chosen for something, not every record. A source
   * with it is not a name that is created, so "already exists a similar one" does not apply to it.
   */
  condicion?: Prisma.Sql;
  /**
   * What is answered as the value when it is more than the searched column (alias `t`): a servicio is told with its
   * proyecto, because its name is only unique inside one. The search and the order still go by the column.
   */
  etiqueta?: Prisma.Sql;
}

const catalogo = (tabla: string): Fuente => ({
  tabla,
  columna: 'nombre',
  normalizador: 'texto',
  conEliminado: false,
  conActivo: true,
  porDependencia: false,
});
const inventario = (tabla: string, normalizador: Normalizador): Fuente => ({
  tabla,
  columna: 'nombre',
  normalizador,
  conEliminado: true,
  conActivo: false,
  porDependencia: false,
});

/** The entities that are records of a table. `lenguaje_framework` and `motor` are free texts: see the service. */
export type EntidadConTabla = Exclude<EntidadSugerencia, 'lenguaje_framework' | 'motor'>;

/**
 * An IP that an equipment can take (HU-09, HU-10, D-123, D-124): current, of the type that goes with it (compared by its
 * normalized name, like the «Asignada a» of HU-18) and that no host or virtual server has. It repeats what the database
 * refuses to save (`validar_ip_equipo()`, the unique `ip_id`) so that the list does not offer what cannot be chosen.
 * `tipo` is written in this file, never taken from the browser.
 */
const ipLibreDeTipo = (tipo: 'Host físico' | 'Servidor virtual') => Prisma.sql`
  EXISTS (SELECT 1 FROM tipo_asignacion_ip ta
           WHERE ta."id" = t."tipo_asignacion_id"
             AND normalizar_texto(ta."nombre") = normalizar_texto(${tipo}::text))
  AND NOT EXISTS (SELECT 1 FROM host_fisico h WHERE h."ip_id" = t."id")
  AND NOT EXISTS (SELECT 1 FROM servidor_virtual s WHERE s."ip_id" = t."id")`;

/**
 * A servicio that another one can depend on (HU-14, D-128): current and of the types that fit, written with its proyecto
 * since two projects can have a servicio with the same name. `tipos` is written in this file, never taken from the browser.
 */
const servicioElegible = (tipos: ('aplicacion' | 'api' | 'base_datos')[]): Fuente => ({
  ...inventario('servicio', 'texto'),
  condicion: Prisma.sql`t."tipo"::text IN (${Prisma.join(tipos)})`,
  etiqueta: Prisma.sql`t."nombre" || ' · ' || (SELECT p."nombre" FROM proyecto p WHERE p."id" = t."proyecto_id")`,
});

export const FUENTES: Record<EntidadConTabla, Fuente> = {
  // The programador reads only id and nombre of the project (D-90): `estado` is never in these queries.
  proyecto: inventario('proyecto', 'texto'),
  dependencia: catalogo('dependencia'),
  area: { ...catalogo('area'), porDependencia: true },
  forti: catalogo('forti'),
  tipo_componente: catalogo('tipo_componente'),
  arquitectura: catalogo('arquitectura'),
  estilo_api: catalogo('estilo_api'),
  despliegue: catalogo('despliegue'),
  criticidad: catalogo('criticidad'),
  sistema_operativo: catalogo('sistema_operativo'),
  version_docker: catalogo('version_docker'),
  version_compose: catalogo('version_compose'),
  estado_respaldo: catalogo('estado_respaldo'),
  tipo_asignacion_ip: catalogo('tipo_asignacion_ip'),
  red: inventario('red', 'nombre'),
  vlan: inventario('vlan', 'nombre'),
  host_fisico: inventario('host_fisico', 'nombre'),
  servidor_virtual: inventario('servidor_virtual', 'nombre'),
  servicio_consumible: servicioElegible(['aplicacion', 'api']),
  base_datos: servicioElegible(['base_datos']),
  ip_para_host: {
    ...inventario('ip', 'texto'),
    columna: 'direccion',
    condicion: ipLibreDeTipo('Host físico'),
  },
  ip_para_servidor_virtual: {
    ...inventario('ip', 'texto'),
    columna: 'direccion',
    condicion: ipLibreDeTipo('Servidor virtual'),
  },
};

// ---- identifiers: the only `Prisma.raw` of the application besides the role of the transaction ----

const IDENTIFIER = /^[a-z][a-z0-9_]*$/;
export function identifier(name: string): Prisma.Sql {
  if (!IDENTIFIER.test(name)) throw new Error(`Not a valid identifier: ${name}`);
  return Prisma.raw(`"${name}"`);
}
const NORMALIZER_SQL: Record<Normalizador, Prisma.Sql> = {
  texto: Prisma.raw('normalizar_texto'),
  nombre: Prisma.raw('normalizar_nombre'),
};

interface Row {
  id: number;
  valor: string;
  activo: boolean | null;
}

export function toSugerencia(row: Row, fuente: Fuente): Sugerencia {
  return fuente.conActivo
    ? { id: row.id, valor: row.valor, activo: row.activo ?? true }
    : { id: row.id, valor: row.valor };
}

/** Fragments that every query of a source shares. `normalized` is what was typed, normalized by the database. */
function parts(fuente: Fuente, dependenciaId?: number, filtrarEliminados = true) {
  const norm = NORMALIZER_SQL[fuente.normalizador];
  const column = identifier(fuente.columna);
  const conditions: Prisma.Sql[] = [];
  // The programador cannot read `eliminado_en` (D-90): for them the row-level policy hides what was deleted.
  if (fuente.conEliminado && filtrarEliminados)
    conditions.push(Prisma.sql`t."eliminado_en" IS NULL`);
  if (fuente.condicion) conditions.push(fuente.condicion);
  if (fuente.porDependencia) {
    if (dependenciaId === undefined) throw new Error('This entity needs a dependencia.');
    conditions.push(Prisma.sql`t."dependencia_id" = ${dependenciaId}`);
  }
  return {
    from: Prisma.sql`FROM ${identifier(fuente.tabla)} t`,
    value: Prisma.sql`t.${column}`,
    shown: fuente.etiqueta ?? Prisma.sql`t.${column}`,
    normalizedValue: Prisma.sql`${norm}(t.${column})`,
    typed: (text: string) => Prisma.sql`${norm}(${text}::text)`,
    active: fuente.conActivo ? Prisma.sql`t."activo"` : Prisma.sql`NULL::boolean`,
    conditions,
  };
}

const where = (conditions: Prisma.Sql[]) =>
  conditions.length > 0 ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}` : Prisma.empty;

/**
 * Values that CONTAIN what was typed, ignoring case, accents and spaces (strpos: no wildcards, so `%` and `_` are
 * ordinary characters). Those that start with it go first. The inactive ones of a catalog are not suggested.
 */
export function consultaSugerencias(
  fuente: Fuente,
  texto: string,
  limite: number,
  dependenciaId?: number,
  filtrarEliminados = true,
): Prisma.Sql {
  const p = parts(fuente, dependenciaId, filtrarEliminados);
  const conditions = [
    ...p.conditions,
    Prisma.sql`strpos(${p.normalizedValue}, ${p.typed(texto)}) > 0`,
  ];
  if (fuente.conActivo) conditions.push(Prisma.sql`t."activo"`);
  return Prisma.sql`
    SELECT t."id" AS id, ${p.shown} AS valor, ${p.active} AS activo
      ${p.from}
      ${where(conditions)}
     ORDER BY (strpos(${p.normalizedValue}, ${p.typed(texto)}) = 1) DESC, ${p.normalizedValue}, ${p.value}
     LIMIT ${limite}`;
}

/**
 * The record that is the same once normalized, and the ones that contain what was typed or are contained in it
 * (only when both have at least PARECIDO_MINIMO characters). Inactive values count: the unique index counts them.
 * `exacto` marks the same one.
 */
export function consultaParecido(
  fuente: Fuente,
  texto: string,
  dependenciaId?: number,
  filtrarEliminados = true,
): Prisma.Sql {
  const p = parts(fuente, dependenciaId, filtrarEliminados);
  const typed = p.typed(texto);
  const similar = Prisma.sql`(
    length(${typed}) >= ${PARECIDO_MINIMO} AND length(${p.normalizedValue}) >= ${PARECIDO_MINIMO}
    AND (strpos(${p.normalizedValue}, ${typed}) > 0 OR strpos(${typed}, ${p.normalizedValue}) > 0))`;
  const conditions = [
    ...p.conditions,
    Prisma.sql`(${p.normalizedValue} = ${typed} OR ${similar})`,
    Prisma.sql`length(${typed}) > 0`,
  ];
  return Prisma.sql`
    SELECT t."id" AS id, ${p.shown} AS valor, ${p.active} AS activo, (${p.normalizedValue} = ${typed}) AS exacto
      ${p.from}
      ${where(conditions)}
     ORDER BY (${p.normalizedValue} = ${typed}) DESC, ${p.normalizedValue}, ${p.value}
     LIMIT ${PARECIDO_MAXIMO + 1}`;
}
