import type { EntidadListado } from '@inventario/shared';
import { Prisma } from '../../generated/prisma/client.js';
import type { TablaEliminable } from '../eliminacion-logica.js';

// What deleting and restoring each kind of record involves (HU-15). The queries only describe it: whoever refuses is
// the database (db/02). Everything here is written by us and the id goes as a parameter. Each query answers
// `entidad`, `id` and `nombre`.

type Consulta = (id: number) => Prisma.Sql;

export interface DefinicionEliminacion {
  tabla: TablaEliminable;
  /** For the three kinds of servicio, the type that the row has to be. */
  tipo?: 'aplicacion' | 'api' | 'base_datos';
  dependientes?: Consulta;
  usadoPor?: Consulta;
  padresEliminados?: Consulta;
  /** The address that is freed when it is deleted. */
  ip?: Consulta;
}

const serviciosVigentes = (columna: Prisma.Sql, id: number) => Prisma.sql`
  SELECT s."tipo"::text AS entidad, s."id" AS id, s."nombre" AS nombre
    FROM servicio s
   WHERE ${columna} = ${id}::int AND s."eliminado_en" IS NULL
   ORDER BY normalizar_texto(s."nombre"), s."id"`;

const usadoPor: Consulta = (id) => Prisma.sql`
  SELECT x."tipo"::text AS entidad, x."id" AS id, x."nombre" || ' · ' || p."nombre" AS nombre
    FROM servicio_relacion r
    JOIN servicio x ON x."id" = r."origen_id"
    JOIN proyecto p ON p."id" = x."proyecto_id"
   WHERE r."destino_id" = ${id}::int AND x."eliminado_en" IS NULL
   ORDER BY normalizar_texto(x."nombre"), x."id"`;

const deServicio = (tipo: 'aplicacion' | 'api' | 'base_datos'): DefinicionEliminacion => ({
  tabla: 'servicio',
  tipo,
  usadoPor,
  padresEliminados: (id) => Prisma.sql`
    SELECT 'proyecto' AS entidad, p."id" AS id, p."nombre" AS nombre
      FROM servicio t JOIN proyecto p ON p."id" = t."proyecto_id"
     WHERE t."id" = ${id}::int AND p."eliminado_en" IS NOT NULL
    UNION ALL
    SELECT 'servidor_virtual' AS entidad, v."id" AS id, v."nombre" AS nombre
      FROM servicio t JOIN servidor_virtual v ON v."id" = t."servidor_virtual_id"
     WHERE t."id" = ${id}::int AND v."eliminado_en" IS NOT NULL`,
});

export const DEFINICIONES_ELIMINACION: Record<EntidadListado, DefinicionEliminacion> = {
  red: {
    tabla: 'red',
    dependientes: (id) => Prisma.sql`
      SELECT 'vlan' AS entidad, v."id" AS id, v."nombre" AS nombre
        FROM vlan v
       WHERE v."red_id" = ${id}::int AND v."eliminado_en" IS NULL
       ORDER BY normalizar_texto(v."nombre"), v."id"`,
  },
  vlan: {
    tabla: 'vlan',
    dependientes: (id) => Prisma.sql`
      SELECT 'ip' AS entidad, i."id" AS id, i."direccion" AS nombre
        FROM ip i
       WHERE i."vlan_id" = ${id}::int AND i."eliminado_en" IS NULL
       ORDER BY i."direccion"::inet, i."id"`,
    padresEliminados: (id) => Prisma.sql`
      SELECT 'red' AS entidad, r."id" AS id, r."nombre" AS nombre
        FROM vlan t JOIN red r ON r."id" = t."red_id"
       WHERE t."id" = ${id}::int AND r."eliminado_en" IS NOT NULL`,
  },
  ip: {
    tabla: 'ip',
    dependientes: (id) => Prisma.sql`
      SELECT 'servidor_virtual' AS entidad, s."id" AS id, s."nombre" AS nombre
        FROM servidor_virtual s
       WHERE s."ip_id" = ${id}::int AND s."eliminado_en" IS NULL
      UNION ALL
      SELECT 'host_fisico' AS entidad, h."id" AS id, h."nombre" AS nombre
        FROM host_fisico h
       WHERE h."ip_id" = ${id}::int AND h."eliminado_en" IS NULL`,
    padresEliminados: (id) => Prisma.sql`
      SELECT 'vlan' AS entidad, v."id" AS id, v."nombre" AS nombre
        FROM ip t JOIN vlan v ON v."id" = t."vlan_id"
       WHERE t."id" = ${id}::int AND v."eliminado_en" IS NOT NULL`,
  },
  host_fisico: {
    tabla: 'host_fisico',
    dependientes: (id) => Prisma.sql`
      SELECT 'servidor_virtual' AS entidad, s."id" AS id, s."nombre" AS nombre
        FROM servidor_virtual s
       WHERE s."host_fisico_id" = ${id}::int AND s."eliminado_en" IS NULL
       ORDER BY normalizar_texto(s."nombre"), s."id"`,
    ip: (id) => Prisma.sql`
      SELECT i."direccion" AS direccion
        FROM host_fisico t JOIN ip i ON i."id" = t."ip_id"
       WHERE t."id" = ${id}::int`,
  },
  servidor_virtual: {
    tabla: 'servidor_virtual',
    dependientes: (id) => serviciosVigentes(Prisma.sql`s."servidor_virtual_id"`, id),
    padresEliminados: (id) => Prisma.sql`
      SELECT 'host_fisico' AS entidad, h."id" AS id, h."nombre" AS nombre
        FROM servidor_virtual t JOIN host_fisico h ON h."id" = t."host_fisico_id"
       WHERE t."id" = ${id}::int AND h."eliminado_en" IS NOT NULL`,
    ip: (id) => Prisma.sql`
      SELECT i."direccion" AS direccion
        FROM servidor_virtual t JOIN ip i ON i."id" = t."ip_id"
       WHERE t."id" = ${id}::int`,
  },
  proyecto: {
    tabla: 'proyecto',
    dependientes: (id) => serviciosVigentes(Prisma.sql`s."proyecto_id"`, id),
  },
  aplicacion: deServicio('aplicacion'),
  api: deServicio('api'),
  base_datos: deServicio('base_datos'),
};
