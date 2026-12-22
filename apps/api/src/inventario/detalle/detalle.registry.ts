import type { EntidadListado } from '@inventario/shared';
import { Prisma } from '../../generated/prisma/client.js';

// The detail of a record of the inventory (HU-17, D-118): what each kind shows and what it is related to. Like the
// registry of the listing, it is the only place that knows the columns, and everything here is written by us: the
// client only sends the entity and the id, and the id goes as a parameter (`Prisma.sql`, never `Prisma.raw`).
// The table is always `t`.

export interface DefinicionDetalle {
  /** `FROM` with its joins; the service adds the ones of the people who created, changed and eliminated it. */
  from: Prisma.Sql;
  /** What the record is called: the name, or the address in the case of an IP. */
  titulo: Prisma.Sql;
  /** The columns that go to `datos`, each `AS` its `snake_case` key. `estado`, the notes and the audit are added. */
  columnas: Prisma.Sql;
  /** Relation key → how to find its records, from the id of this one. */
  relaciones: Record<string, (id: number) => Prisma.Sql>;
}

// A relation is a query that answers `entidad`, `id`, `nombre`, `eliminado` and `orden` (what the list is sorted by).
// A record that this one points to is shown even if it is eliminated, so that the link does not vanish (D-57); the
// lists of what points to this one leave out the eliminated, like the counts of the listings. The addresses sort as
// numbers (10.0.0.9 before 10.0.0.10), written with zeros on the left so that `orden` can stay text.

const texto = (expression: Prisma.Sql) => Prisma.sql`normalizar_texto(${expression})`;
const vigente = Prisma.sql`false AS eliminado`;
const entidad = (name: EntidadListado) => Prisma.sql`${name}::text AS entidad`;

// The servicios that hang from a record, as links: «aplicacion», «api» or «base_datos» by its type.
const serviciosDe = (donde: Prisma.Sql) => Prisma.sql`
        SELECT s."tipo"::text AS entidad, s."id" AS id, s."nombre" AS nombre, ${vigente},
               ${texto(Prisma.sql`s."nombre"`)} AS orden
          FROM servicio s
         WHERE ${donde} AND s."eliminado_en" IS NULL AND s."tipo" IN ('aplicacion', 'api', 'base_datos')`;

/** What an aplicacion and an API point to: its proyecto and, if it has one, its servidor virtual. */
const relacionesDelServicio: DefinicionDetalle['relaciones'] = {
  proyecto: (id) => Prisma.sql`
        SELECT ${entidad('proyecto')}, p."id" AS id, p."nombre" AS nombre,
               (p."eliminado_en" IS NOT NULL) AS eliminado, '' AS orden
          FROM servicio t JOIN proyecto p ON p."id" = t."proyecto_id"
         WHERE t."id" = ${id}::int`,
  servidor_virtual: (id) => Prisma.sql`
        SELECT ${entidad('servidor_virtual')}, v."id" AS id, v."nombre" AS nombre,
               (v."eliminado_en" IS NOT NULL) AS eliminado, '' AS orden
          FROM servicio t JOIN servidor_virtual v ON v."id" = t."servidor_virtual_id"
         WHERE t."id" = ${id}::int`,
};

// What a servicio depends on and who depends on it (HU-14, D-80, D-128). The rows of `servicio_relacion` are never
// deleted with the servicio: they stop showing while either end is eliminated (D-76, P-70), and come back if it is
// restored. Each link says the proyecto too, since two projects can have a servicio with the same name.
const ORIGEN = Prisma.sql`r."origen_id"`;
const DESTINO = Prisma.sql`r."destino_id"`;
const dependencia = (sentido: 'destinos' | 'origenes', tipos: string[], id: number) => {
  const [mio, otro] = sentido === 'destinos' ? [ORIGEN, DESTINO] : [DESTINO, ORIGEN];
  return Prisma.sql`
        SELECT x."tipo"::text AS entidad, x."id" AS id, x."nombre" || ' · ' || p."nombre" AS nombre, ${vigente},
               ${texto(Prisma.sql`x."nombre"`)} AS orden
          FROM servicio_relacion r
          JOIN servicio yo ON yo."id" = ${mio}
          JOIN servicio x ON x."id" = ${otro}
          JOIN proyecto p ON p."id" = x."proyecto_id"
         WHERE yo."id" = ${id}::int AND yo."eliminado_en" IS NULL AND x."eliminado_en" IS NULL
           AND x."tipo"::text = ANY(${tipos}::text[])`;
};

/** What an aplicacion or an API consumes, queries and is consumed by. */
const relacionesDeDependencia: DefinicionDetalle['relaciones'] = {
  consume: (id) => dependencia('destinos', ['aplicacion', 'api'], id),
  consulta: (id) => dependencia('destinos', ['base_datos'], id),
  consumida_por: (id) => dependencia('origenes', ['aplicacion', 'api'], id),
};

export const DEFINICIONES_DETALLE: Record<EntidadListado, DefinicionDetalle> = {
  red: {
    from: Prisma.sql`red t JOIN forti f ON f."id" = t."forti_id"`,
    titulo: Prisma.sql`t."nombre"`,
    columnas: Prisma.sql`
      t."nombre" AS nombre, f."nombre" AS forti, t."descripcion" AS descripcion,
      t."segmento_cidr" AS segmento_cidr`,
    relaciones: {
      vlans: (id) => Prisma.sql`
        SELECT ${entidad('vlan')}, v."id" AS id, v."nombre" AS nombre, ${vigente},
               ${texto(Prisma.sql`v."nombre"`)} AS orden
          FROM vlan v
         WHERE v."red_id" = ${id}::int AND v."eliminado_en" IS NULL`,
    },
  },

  vlan: {
    from: Prisma.sql`vlan t JOIN red r ON r."id" = t."red_id" JOIN forti f ON f."id" = t."forti_id"`,
    titulo: Prisma.sql`t."nombre"`,
    columnas: Prisma.sql`
      t."nombre" AS nombre, r."nombre" AS red, f."nombre" AS forti, t."descripcion" AS descripcion,
      t."segmento_cidr" AS segmento_cidr, t."puerta_enlace" AS puerta_enlace,
      to_char(t."fecha_vencimiento", 'YYYY-MM-DD') AS fecha_vencimiento`,
    relaciones: {
      red: (id) => Prisma.sql`
        SELECT ${entidad('red')}, r."id" AS id, r."nombre" AS nombre,
               (r."eliminado_en" IS NOT NULL) AS eliminado, '' AS orden
          FROM vlan t JOIN red r ON r."id" = t."red_id"
         WHERE t."id" = ${id}::int`,
      ips: (id) => Prisma.sql`
        SELECT ${entidad('ip')}, i."id" AS id, i."direccion" AS nombre, ${vigente},
               lpad((i."direccion"::inet - '0.0.0.0'::inet)::text, 12, '0') AS orden
          FROM ip i
         WHERE i."vlan_id" = ${id}::int AND i."eliminado_en" IS NULL`,
    },
  },

  ip: {
    from: Prisma.sql`ip t
      JOIN vlan v ON v."id" = t."vlan_id"
      JOIN tipo_asignacion_ip ta ON ta."id" = t."tipo_asignacion_id"
      LEFT JOIN servidor_virtual sv ON sv."ip_id" = t."id" AND sv."eliminado_en" IS NULL
      LEFT JOIN host_fisico h ON h."ip_id" = t."id" AND h."eliminado_en" IS NULL`,
    titulo: Prisma.sql`t."direccion"`,
    columnas: Prisma.sql`
      t."direccion" AS direccion, t."nombre" AS nombre, v."nombre" AS vlan,
      ta."nombre" AS tipo_asignacion, coalesce(sv."nombre", h."nombre") AS asignada_a,
      to_char(t."fecha_vencimiento", 'YYYY-MM-DD') AS fecha_vencimiento`,
    relaciones: {
      vlan: (id) => Prisma.sql`
        SELECT ${entidad('vlan')}, v."id" AS id, v."nombre" AS nombre,
               (v."eliminado_en" IS NOT NULL) AS eliminado, '' AS orden
          FROM ip t JOIN vlan v ON v."id" = t."vlan_id"
         WHERE t."id" = ${id}::int`,
      // The one that has the address: a virtual server or a physical host (the database lets it be only one of them)
      equipo: (id) => Prisma.sql`
        SELECT ${entidad('servidor_virtual')}, s."id" AS id, s."nombre" AS nombre, ${vigente},
               ${texto(Prisma.sql`s."nombre"`)} AS orden
          FROM servidor_virtual s
         WHERE s."ip_id" = ${id}::int AND s."eliminado_en" IS NULL
        UNION ALL
        SELECT ${entidad('host_fisico')}, h."id" AS id, h."nombre" AS nombre, ${vigente},
               ${texto(Prisma.sql`h."nombre"`)} AS orden
          FROM host_fisico h
         WHERE h."ip_id" = ${id}::int AND h."eliminado_en" IS NULL`,
    },
  },

  host_fisico: {
    from: Prisma.sql`host_fisico t LEFT JOIN ip i ON i."id" = t."ip_id"`,
    titulo: Prisma.sql`t."nombre"`,
    columnas: Prisma.sql`
      t."nombre" AS nombre, t."descripcion" AS descripcion, t."ubicacion" AS ubicacion,
      i."direccion" AS ip`,
    relaciones: {
      ip: (id) => Prisma.sql`
        SELECT ${entidad('ip')}, i."id" AS id, i."direccion" AS nombre,
               (i."eliminado_en" IS NOT NULL) AS eliminado, '' AS orden
          FROM host_fisico t JOIN ip i ON i."id" = t."ip_id"
         WHERE t."id" = ${id}::int`,
      servidores_virtuales: (id) => Prisma.sql`
        SELECT ${entidad('servidor_virtual')}, s."id" AS id, s."nombre" AS nombre, ${vigente},
               ${texto(Prisma.sql`s."nombre"`)} AS orden
          FROM servidor_virtual s
         WHERE s."host_fisico_id" = ${id}::int AND s."eliminado_en" IS NULL`,
    },
  },

  // Its services are listed here (HU-12); its solicitudes when their own detail exists (H6): until then the listing of
  // the proyectos only counts them. The dependencia and the area are values of a catalog: they are not a link.
  proyecto: {
    from: Prisma.sql`proyecto t
      JOIN dependencia d ON d."id" = t."dependencia_id"
      LEFT JOIN area a ON a."id" = t."area_id"`,
    titulo: Prisma.sql`t."nombre"`,
    columnas: Prisma.sql`
      t."nombre" AS nombre, t."descripcion" AS descripcion,
      d."nombre" AS dependencia, a."nombre" AS area,
      t."motivo_creacion" AS motivo_creacion,
      to_char(t."fecha_vencimiento", 'YYYY-MM-DD') AS fecha_vencimiento`,
    relaciones: {
      servicios: (id) => serviciosDe(Prisma.sql`s."proyecto_id" = ${id}::int`),
    },
  },

  // An aplicacion and an API are rows of `servicio` (`t`, filtered by its type) with their extension (`e`, HU-12, D-126).
  aplicacion: {
    from: Prisma.sql`servicio t
      JOIN aplicacion e ON e."servicio_id" = t."id" AND t."tipo" = 'aplicacion'
      JOIN proyecto p ON p."id" = t."proyecto_id"
      LEFT JOIN tipo_componente tc ON tc."id" = e."tipo_componente_id"
      LEFT JOIN arquitectura ar ON ar."id" = e."arquitectura_id"
      LEFT JOIN despliegue d ON d."id" = e."despliegue_id"
      LEFT JOIN criticidad c ON c."id" = t."criticidad_id"
      LEFT JOIN servidor_virtual sv ON sv."id" = t."servidor_virtual_id"`,
    titulo: Prisma.sql`t."nombre"`,
    columnas: Prisma.sql`
      t."nombre" AS nombre, p."nombre" AS proyecto, tc."nombre" AS tipo_componente,
      ar."nombre" AS arquitectura, d."nombre" AS despliegue, c."nombre" AS criticidad,
      e."lenguaje_framework" AS lenguaje_framework, e."version_lenguaje" AS version_lenguaje,
      e."repositorio" AS repositorio, e."es_propia" AS es_propia, e."propietario" AS propietario,
      e."host_fqdn" AS host_fqdn, sv."nombre" AS servidor_virtual,
      t."motivo_creacion" AS motivo_creacion,
      to_char(t."fecha_vencimiento", 'YYYY-MM-DD') AS fecha_vencimiento`,
    relaciones: { ...relacionesDelServicio, ...relacionesDeDependencia },
  },

  api: {
    from: Prisma.sql`servicio t
      JOIN api e ON e."servicio_id" = t."id" AND t."tipo" = 'api'
      JOIN proyecto p ON p."id" = t."proyecto_id"
      LEFT JOIN estilo_api es ON es."id" = e."estilo_id"
      LEFT JOIN despliegue d ON d."id" = e."despliegue_id"
      LEFT JOIN criticidad c ON c."id" = t."criticidad_id"
      LEFT JOIN servidor_virtual sv ON sv."id" = t."servidor_virtual_id"`,
    titulo: Prisma.sql`t."nombre"`,
    columnas: Prisma.sql`
      t."nombre" AS nombre, p."nombre" AS proyecto, es."nombre" AS estilo,
      e."version_api" AS version_api, d."nombre" AS despliegue, c."nombre" AS criticidad,
      e."lenguaje_framework" AS lenguaje_framework, e."version_lenguaje" AS version_lenguaje,
      e."repositorio" AS repositorio, e."propietario" AS propietario,
      sv."nombre" AS servidor_virtual,
      t."motivo_creacion" AS motivo_creacion,
      to_char(t."fecha_vencimiento", 'YYYY-MM-DD') AS fecha_vencimiento`,
    relaciones: { ...relacionesDelServicio, ...relacionesDeDependencia },
  },

  base_datos: {
    from: Prisma.sql`servicio t
      JOIN base_datos e ON e."servicio_id" = t."id" AND t."tipo" = 'base_datos'
      JOIN proyecto p ON p."id" = t."proyecto_id"
      LEFT JOIN estado_respaldo er ON er."id" = e."estado_respaldo_id"
      LEFT JOIN criticidad c ON c."id" = t."criticidad_id"
      LEFT JOIN servidor_virtual sv ON sv."id" = t."servidor_virtual_id"`,
    titulo: Prisma.sql`t."nombre"`,
    columnas: Prisma.sql`
      t."nombre" AS nombre, p."nombre" AS proyecto, e."motor" AS motor, e."version" AS version,
      e."puerto" AS puerto, e."en_contenedor" AS en_contenedor, e."ruta_servidor" AS ruta_servidor,
      e."usuario_bd" AS usuario_bd, er."nombre" AS estado_respaldo, c."nombre" AS criticidad,
      sv."nombre" AS servidor_virtual,
      t."motivo_creacion" AS motivo_creacion,
      to_char(t."fecha_vencimiento", 'YYYY-MM-DD') AS fecha_vencimiento`,
    relaciones: {
      ...relacionesDelServicio,
      consultada_por: (id) => dependencia('origenes', ['aplicacion', 'api'], id),
    },
  },

  servidor_virtual: {
    from: Prisma.sql`servidor_virtual t
      JOIN host_fisico h ON h."id" = t."host_fisico_id"
      LEFT JOIN ip i ON i."id" = t."ip_id"
      LEFT JOIN sistema_operativo so ON so."id" = t."sistema_operativo_id"
      LEFT JOIN version_docker vd ON vd."id" = t."version_docker_id"
      LEFT JOIN version_compose vc ON vc."id" = t."version_compose_id"`,
    titulo: Prisma.sql`t."nombre"`,
    columnas: Prisma.sql`
      t."nombre" AS nombre, t."cpu" AS cpu, t."memoria_gb"::float8 AS memoria_gb,
      t."num_discos" AS num_discos, t."espacio_disco_gb"::float8 AS espacio_disco_gb,
      so."nombre" AS sistema_operativo, vd."nombre" AS version_docker, vc."nombre" AS version_compose,
      h."nombre" AS host_fisico, i."direccion" AS ip,
      t."migrar_nube" AS migrar_nube, t."convertir_contenedor" AS convertir_contenedor,
      to_char(t."fecha_vencimiento", 'YYYY-MM-DD') AS fecha_vencimiento`,
    relaciones: {
      host_fisico: (id) => Prisma.sql`
        SELECT ${entidad('host_fisico')}, h."id" AS id, h."nombre" AS nombre,
               (h."eliminado_en" IS NOT NULL) AS eliminado, '' AS orden
          FROM servidor_virtual t JOIN host_fisico h ON h."id" = t."host_fisico_id"
         WHERE t."id" = ${id}::int`,
      ip: (id) => Prisma.sql`
        SELECT ${entidad('ip')}, i."id" AS id, i."direccion" AS nombre,
               (i."eliminado_en" IS NOT NULL) AS eliminado, '' AS orden
          FROM servidor_virtual t JOIN ip i ON i."id" = t."ip_id"
         WHERE t."id" = ${id}::int`,
      servicios: (id) => serviciosDe(Prisma.sql`s."servidor_virtual_id" = ${id}::int`),
    },
  },
};
