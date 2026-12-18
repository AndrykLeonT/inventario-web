// What each catalog is and who uses it (HT-11, D-90). The table and the columns that point at it come from the
// constants of this file, never from what the browser sends: the catalog is checked against a closed list first, and
// the identifiers go through the same check as the registry of the suggestions (`identifier`, the only place that
// writes one into a query). test/catalogos-registry.spec.ts compares this list with the real foreign keys of the
// database: a column that points at a catalog and is missing here would make "En uso" say 0 for something that is in
// use, so the test fails until it is added.
import type { Catalogo } from '@inventario/shared';
import { Prisma } from '../generated/prisma/client.js';
import { identifier } from '../sugerencias/fuentes.js';

export interface Uso {
  tabla: string;
  columna: string;
}

export interface Definicion {
  tabla: Catalogo;
  /** The columns of other tables that point at a row of this catalog (all of them, deleted records included). */
  usos: readonly Uso[];
}

const uso = (tabla: string, columna: string): Uso => ({ tabla, columna });

export const DEFINICIONES: Record<Catalogo, Definicion> = {
  tipo_componente: { tabla: 'tipo_componente', usos: [uso('aplicacion', 'tipo_componente_id')] },
  arquitectura: { tabla: 'arquitectura', usos: [uso('aplicacion', 'arquitectura_id')] },
  estilo_api: { tabla: 'estilo_api', usos: [uso('api', 'estilo_id')] },
  despliegue: {
    tabla: 'despliegue',
    usos: [uso('aplicacion', 'despliegue_id'), uso('api', 'despliegue_id')],
  },
  criticidad: { tabla: 'criticidad', usos: [uso('servicio', 'criticidad_id')] },
  sistema_operativo: {
    tabla: 'sistema_operativo',
    usos: [uso('servidor_virtual', 'sistema_operativo_id')],
  },
  version_docker: { tabla: 'version_docker', usos: [uso('servidor_virtual', 'version_docker_id')] },
  version_compose: {
    tabla: 'version_compose',
    usos: [uso('servidor_virtual', 'version_compose_id')],
  },
  estado_respaldo: { tabla: 'estado_respaldo', usos: [uso('base_datos', 'estado_respaldo_id')] },
  tipo_asignacion_ip: { tabla: 'tipo_asignacion_ip', usos: [uso('ip', 'tipo_asignacion_id')] },
  forti: { tabla: 'forti', usos: [uso('red', 'forti_id'), uso('vlan', 'forti_id')] },
  dependencia: {
    tabla: 'dependencia',
    usos: [
      uso('area', 'dependencia_id'),
      uso('usuario', 'dependencia_id'),
      uso('proyecto', 'dependencia_id'),
      uso('solicitud', 'dependencia_id'),
    ],
  },
  area: { tabla: 'area', usos: [uso('proyecto', 'area_id'), uso('solicitud', 'area_id')] },
};

/** The name of the unique index of the catalog (db/01): what a repeated name violates. */
export const indiceUnico = (catalogo: Catalogo): string => `uq_${catalogo}_nombre`;

/** How many records use the row `t` of the catalog (a correlated sum, so the list is one query). */
function enUso(definicion: Definicion): Prisma.Sql {
  const counts = definicion.usos.map(
    ({ tabla, columna }) =>
      Prisma.sql`(SELECT count(*)::int FROM ${identifier(tabla)} u WHERE u.${identifier(columna)} = t."id")`,
  );
  return Prisma.join(counts, ' + ');
}

export interface SelectOptions {
  /** Extra conditions; they refer to the catalog as `t`. */
  conditions?: Prisma.Sql[];
}

/**
 * The values of a catalog with what the list shows: the state, how many records use each, and, for the areas,
 * the dependencia, and, for the dependencias, how many areas they have and how many of them are active.
 */
export function consultaValores(
  catalogo: Catalogo,
  { conditions = [] }: SelectOptions = {},
): Prisma.Sql {
  const definicion = DEFINICIONES[catalogo];
  const table = identifier(definicion.tabla);
  const where =
    conditions.length > 0 ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}` : Prisma.empty;
  const isArea = catalogo === 'area';
  const isDependencia = catalogo === 'dependencia';
  return Prisma.sql`
    SELECT t."id" AS id, t."nombre" AS nombre, t."activo" AS activo, (${enUso(definicion)}) AS en_uso,
           ${isArea ? Prisma.sql`t."dependencia_id"` : Prisma.sql`NULL::int`} AS dependencia_id,
           ${isArea ? Prisma.sql`d."nombre"` : Prisma.sql`NULL::varchar`} AS dependencia_nombre,
           ${isDependencia ? Prisma.sql`(SELECT count(*)::int FROM area a WHERE a."dependencia_id" = t."id")` : Prisma.sql`NULL::int`} AS areas,
           ${isDependencia ? Prisma.sql`(SELECT count(*)::int FROM area a WHERE a."dependencia_id" = t."id" AND a."activo")` : Prisma.sql`NULL::int`} AS areas_activas
      FROM ${table} t
      ${isArea ? Prisma.sql`JOIN dependencia d ON d."id" = t."dependencia_id"` : Prisma.empty}
      ${where}
     ORDER BY ${isArea ? Prisma.sql`normalizar_texto(d."nombre"), ` : Prisma.empty}normalizar_texto(t."nombre"), t."id"`;
}

/** How many values each catalog has: the numbers of the side selector. One query for the 13. */
export function consultaTotales(): Prisma.Sql {
  const selects = (Object.keys(DEFINICIONES) as Catalogo[]).map(
    (catalogo) =>
      Prisma.sql`SELECT ${catalogo}::text AS catalogo, count(*)::int AS total FROM ${identifier(DEFINICIONES[catalogo].tabla)}`,
  );
  return Prisma.join(selects, ' UNION ALL ');
}
