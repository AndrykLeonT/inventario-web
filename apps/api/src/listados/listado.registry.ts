import type { Disponibilidad, EntidadListado } from '@inventario/shared';
import { Prisma } from '../generated/prisma/client.js';

// The listing of the inventory (HU-16.1): what each kind of record shows, searches, sorts by and filters by. It is the
// only place that knows the columns, like the registry of the catalogs. Everything here is written by us, never built
// from what the client sends: the client only chooses among the keys of `orden` and `filtros`, and its values go as
// parameters (`Prisma.sql`), so there is no way to put its text into the query.
//
// The table is always `t`. A count of what is related counts only what is not eliminated.

export interface DefinicionListado {
  /** `FROM` with its joins. */
  from: Prisma.Sql;
  /** The columns of the answer; `estado` and `eliminado` are added by the service. */
  columnas: Prisma.Sql;
  /** The texts that the search looks in. */
  buscar: Prisma.Sql[];
  /** key → expression to sort by (text through `normalizar_texto`, so "á" and "a" sort together). */
  orden: Record<string, Prisma.Sql>;
  /** key (`forti_id`) → column that has to be equal to the value. */
  filtros: Record<string, Prisma.Sql>;
  /** Only the IP: the condition of «asignada» (an equipment uses it) and of «libre» (none does). */
  disponibilidad?: Record<Disponibilidad, Prisma.Sql>;
}

const texto = (expression: Prisma.Sql) => Prisma.sql`normalizar_texto(${expression})`;

export const DEFINICIONES: Record<EntidadListado, DefinicionListado> = {
  red: {
    from: Prisma.sql`red t JOIN forti f ON f."id" = t."forti_id"`,
    columnas: Prisma.sql`
      t."nombre" AS nombre, t."descripcion" AS descripcion, t."segmento_cidr" AS segmento_cidr,
      t."forti_id" AS forti_id, f."nombre" AS forti,
      (SELECT count(*)::int FROM vlan v WHERE v."red_id" = t."id" AND v."eliminado_en" IS NULL) AS vlans`,
    buscar: [Prisma.sql`t."nombre"`, Prisma.sql`t."descripcion"`, Prisma.sql`t."segmento_cidr"`],
    orden: {
      nombre: texto(Prisma.sql`t."nombre"`),
      forti: texto(Prisma.sql`f."nombre"`),
      segmento_cidr: Prisma.sql`t."segmento_cidr"::inet`,
      vlans: Prisma.sql`(SELECT count(*) FROM vlan v WHERE v."red_id" = t."id" AND v."eliminado_en" IS NULL)`,
      estado: Prisma.sql`t."estado"::text`,
    },
    filtros: { forti_id: Prisma.sql`t."forti_id"` },
  },

  vlan: {
    from: Prisma.sql`vlan t JOIN red r ON r."id" = t."red_id" JOIN forti f ON f."id" = t."forti_id"`,
    columnas: Prisma.sql`
      t."nombre" AS nombre, t."descripcion" AS descripcion, t."segmento_cidr" AS segmento_cidr,
      t."puerta_enlace" AS puerta_enlace, t."red_id" AS red_id, r."nombre" AS red,
      t."forti_id" AS forti_id, f."nombre" AS forti,
      (SELECT count(*)::int FROM ip i WHERE i."vlan_id" = t."id" AND i."eliminado_en" IS NULL) AS ips,
      to_char(t."fecha_vencimiento", 'YYYY-MM-DD') AS fecha_vencimiento`,
    buscar: [
      Prisma.sql`t."nombre"`,
      Prisma.sql`t."descripcion"`,
      Prisma.sql`t."segmento_cidr"`,
      Prisma.sql`t."puerta_enlace"`,
      Prisma.sql`r."nombre"`,
    ],
    orden: {
      nombre: texto(Prisma.sql`t."nombre"`),
      red: texto(Prisma.sql`r."nombre"`),
      forti: texto(Prisma.sql`f."nombre"`),
      segmento_cidr: Prisma.sql`t."segmento_cidr"::inet`,
      ips: Prisma.sql`(SELECT count(*) FROM ip i WHERE i."vlan_id" = t."id" AND i."eliminado_en" IS NULL)`,
      estado: Prisma.sql`t."estado"::text`,
      fecha_vencimiento: Prisma.sql`t."fecha_vencimiento"`,
    },
    filtros: { red_id: Prisma.sql`t."red_id"`, forti_id: Prisma.sql`t."forti_id"` },
  },

  ip: {
    from: Prisma.sql`ip t
      JOIN vlan v ON v."id" = t."vlan_id"
      JOIN tipo_asignacion_ip ta ON ta."id" = t."tipo_asignacion_id"
      LEFT JOIN servidor_virtual sv ON sv."ip_id" = t."id" AND sv."eliminado_en" IS NULL
      LEFT JOIN host_fisico h ON h."ip_id" = t."id" AND h."eliminado_en" IS NULL`,
    columnas: Prisma.sql`
      t."direccion" AS direccion, t."nombre" AS nombre,
      t."vlan_id" AS vlan_id, v."nombre" AS vlan,
      t."tipo_asignacion_id" AS tipo_asignacion_id, ta."nombre" AS tipo_asignacion,
      CASE WHEN sv."id" IS NOT NULL THEN 'servidor_virtual' WHEN h."id" IS NOT NULL THEN 'host_fisico' END AS equipo_tipo,
      coalesce(sv."id", h."id") AS equipo_id,
      coalesce(sv."nombre", h."nombre") AS equipo,
      to_char(t."fecha_vencimiento", 'YYYY-MM-DD') AS fecha_vencimiento`,
    buscar: [
      Prisma.sql`t."direccion"`,
      Prisma.sql`t."nombre"`,
      Prisma.sql`v."nombre"`,
      Prisma.sql`ta."nombre"`,
      Prisma.sql`sv."nombre"`,
      Prisma.sql`h."nombre"`,
    ],
    orden: {
      // 10.0.0.9 before 10.0.0.10: sorted as an address, not as text
      direccion: Prisma.sql`t."direccion"::inet`,
      vlan: texto(Prisma.sql`v."nombre"`),
      nombre: texto(Prisma.sql`t."nombre"`),
      tipo_asignacion: texto(Prisma.sql`ta."nombre"`),
      equipo: texto(Prisma.sql`coalesce(sv."nombre", h."nombre")`),
      estado: Prisma.sql`t."estado"::text`,
      fecha_vencimiento: Prisma.sql`t."fecha_vencimiento"`,
    },
    filtros: {
      vlan_id: Prisma.sql`t."vlan_id"`,
      tipo_asignacion_id: Prisma.sql`t."tipo_asignacion_id"`,
    },
    // `sv` and `h` are the virtual server and the host that have the address, as long as they are not eliminated
    disponibilidad: {
      asignada: Prisma.sql`(sv."id" IS NOT NULL OR h."id" IS NOT NULL)`,
      libre: Prisma.sql`(sv."id" IS NULL AND h."id" IS NULL)`,
    },
  },

  host_fisico: {
    from: Prisma.sql`host_fisico t LEFT JOIN ip i ON i."id" = t."ip_id"`,
    columnas: Prisma.sql`
      t."nombre" AS nombre, t."descripcion" AS descripcion, t."ubicacion" AS ubicacion,
      t."ip_id" AS ip_id, i."direccion" AS ip,
      (SELECT count(*)::int FROM servidor_virtual s WHERE s."host_fisico_id" = t."id" AND s."eliminado_en" IS NULL) AS servidores_virtuales`,
    buscar: [
      Prisma.sql`t."nombre"`,
      Prisma.sql`t."descripcion"`,
      Prisma.sql`t."ubicacion"`,
      Prisma.sql`i."direccion"`,
    ],
    orden: {
      nombre: texto(Prisma.sql`t."nombre"`),
      ip: Prisma.sql`i."direccion"::inet`,
      ubicacion: texto(Prisma.sql`t."ubicacion"`),
      servidores_virtuales: Prisma.sql`(SELECT count(*) FROM servidor_virtual s WHERE s."host_fisico_id" = t."id" AND s."eliminado_en" IS NULL)`,
      estado: Prisma.sql`t."estado"::text`,
    },
    filtros: {},
  },

  proyecto: {
    from: Prisma.sql`proyecto t
      JOIN dependencia d ON d."id" = t."dependencia_id"
      LEFT JOIN area a ON a."id" = t."area_id"`,
    columnas: Prisma.sql`
      t."nombre" AS nombre, t."descripcion" AS descripcion,
      t."dependencia_id" AS dependencia_id, d."nombre" AS dependencia,
      t."area_id" AS area_id, a."nombre" AS area,
      (SELECT count(*)::int FROM servicio s WHERE s."proyecto_id" = t."id" AND s."eliminado_en" IS NULL) AS servicios,
      (SELECT count(*)::int FROM solicitud so WHERE so."proyecto_id" = t."id") AS solicitudes,
      to_char(t."fecha_vencimiento", 'YYYY-MM-DD') AS fecha_vencimiento`,
    buscar: [
      Prisma.sql`t."nombre"`,
      Prisma.sql`t."descripcion"`,
      Prisma.sql`d."nombre"`,
      Prisma.sql`a."nombre"`,
    ],
    orden: {
      nombre: texto(Prisma.sql`t."nombre"`),
      dependencia: texto(Prisma.sql`d."nombre"`),
      area: texto(Prisma.sql`a."nombre"`),
      servicios: Prisma.sql`(SELECT count(*) FROM servicio s WHERE s."proyecto_id" = t."id" AND s."eliminado_en" IS NULL)`,
      solicitudes: Prisma.sql`(SELECT count(*) FROM solicitud so WHERE so."proyecto_id" = t."id")`,
      estado: Prisma.sql`t."estado"::text`,
      fecha_vencimiento: Prisma.sql`t."fecha_vencimiento"`,
    },
    filtros: { dependencia_id: Prisma.sql`t."dependencia_id"`, area_id: Prisma.sql`t."area_id"` },
  },

  // An aplicacion and an API are rows of `servicio` (`t`, filtered by its type) with their extension (`e`, HU-12, D-126).
  aplicacion: {
    from: Prisma.sql`servicio t
      JOIN aplicacion e ON e."servicio_id" = t."id" AND t."tipo" = 'aplicacion'
      JOIN proyecto p ON p."id" = t."proyecto_id"
      LEFT JOIN tipo_componente tc ON tc."id" = e."tipo_componente_id"
      LEFT JOIN despliegue d ON d."id" = e."despliegue_id"
      LEFT JOIN criticidad c ON c."id" = t."criticidad_id"
      LEFT JOIN servidor_virtual sv ON sv."id" = t."servidor_virtual_id"`,
    columnas: Prisma.sql`
      t."nombre" AS nombre, t."proyecto_id" AS proyecto_id, p."nombre" AS proyecto,
      e."tipo_componente_id" AS tipo_componente_id, tc."nombre" AS tipo_componente,
      e."arquitectura_id" AS arquitectura_id,
      e."despliegue_id" AS despliegue_id, d."nombre" AS despliegue,
      t."criticidad_id" AS criticidad_id, c."nombre" AS criticidad,
      t."servidor_virtual_id" AS servidor_virtual_id, sv."nombre" AS servidor_virtual,
      to_char(t."fecha_vencimiento", 'YYYY-MM-DD') AS fecha_vencimiento`,
    buscar: [
      Prisma.sql`t."nombre"`,
      Prisma.sql`p."nombre"`,
      Prisma.sql`tc."nombre"`,
      Prisma.sql`d."nombre"`,
      Prisma.sql`sv."nombre"`,
      Prisma.sql`e."propietario"`,
      Prisma.sql`e."host_fqdn"`,
    ],
    orden: {
      nombre: texto(Prisma.sql`t."nombre"`),
      proyecto: texto(Prisma.sql`p."nombre"`),
      tipo_componente: texto(Prisma.sql`tc."nombre"`),
      despliegue: texto(Prisma.sql`d."nombre"`),
      criticidad: texto(Prisma.sql`c."nombre"`),
      servidor_virtual: texto(Prisma.sql`sv."nombre"`),
      estado: Prisma.sql`t."estado"::text`,
      fecha_vencimiento: Prisma.sql`t."fecha_vencimiento"`,
    },
    filtros: {
      proyecto_id: Prisma.sql`t."proyecto_id"`,
      tipo_componente_id: Prisma.sql`e."tipo_componente_id"`,
      arquitectura_id: Prisma.sql`e."arquitectura_id"`,
      despliegue_id: Prisma.sql`e."despliegue_id"`,
      criticidad_id: Prisma.sql`t."criticidad_id"`,
      servidor_virtual_id: Prisma.sql`t."servidor_virtual_id"`,
    },
  },

  api: {
    from: Prisma.sql`servicio t
      JOIN api e ON e."servicio_id" = t."id" AND t."tipo" = 'api'
      JOIN proyecto p ON p."id" = t."proyecto_id"
      LEFT JOIN estilo_api es ON es."id" = e."estilo_id"
      LEFT JOIN despliegue d ON d."id" = e."despliegue_id"
      LEFT JOIN criticidad c ON c."id" = t."criticidad_id"
      LEFT JOIN servidor_virtual sv ON sv."id" = t."servidor_virtual_id"`,
    columnas: Prisma.sql`
      t."nombre" AS nombre, t."proyecto_id" AS proyecto_id, p."nombre" AS proyecto,
      e."estilo_id" AS estilo_id, es."nombre" AS estilo, e."version_api" AS version_api,
      e."despliegue_id" AS despliegue_id, d."nombre" AS despliegue,
      t."criticidad_id" AS criticidad_id, c."nombre" AS criticidad,
      t."servidor_virtual_id" AS servidor_virtual_id, sv."nombre" AS servidor_virtual,
      to_char(t."fecha_vencimiento", 'YYYY-MM-DD') AS fecha_vencimiento`,
    buscar: [
      Prisma.sql`t."nombre"`,
      Prisma.sql`p."nombre"`,
      Prisma.sql`es."nombre"`,
      Prisma.sql`d."nombre"`,
      Prisma.sql`sv."nombre"`,
      Prisma.sql`e."propietario"`,
    ],
    orden: {
      nombre: texto(Prisma.sql`t."nombre"`),
      proyecto: texto(Prisma.sql`p."nombre"`),
      estilo: texto(Prisma.sql`es."nombre"`),
      despliegue: texto(Prisma.sql`d."nombre"`),
      criticidad: texto(Prisma.sql`c."nombre"`),
      servidor_virtual: texto(Prisma.sql`sv."nombre"`),
      estado: Prisma.sql`t."estado"::text`,
      fecha_vencimiento: Prisma.sql`t."fecha_vencimiento"`,
    },
    filtros: {
      proyecto_id: Prisma.sql`t."proyecto_id"`,
      estilo_id: Prisma.sql`e."estilo_id"`,
      despliegue_id: Prisma.sql`e."despliegue_id"`,
      criticidad_id: Prisma.sql`t."criticidad_id"`,
      servidor_virtual_id: Prisma.sql`t."servidor_virtual_id"`,
    },
  },

  // A base de datos is a row of `servicio` with its extension, like the aplicacion and the API (HU-13, D-127).
  base_datos: {
    from: Prisma.sql`servicio t
      JOIN base_datos e ON e."servicio_id" = t."id" AND t."tipo" = 'base_datos'
      JOIN proyecto p ON p."id" = t."proyecto_id"
      LEFT JOIN estado_respaldo er ON er."id" = e."estado_respaldo_id"
      LEFT JOIN criticidad c ON c."id" = t."criticidad_id"
      LEFT JOIN servidor_virtual sv ON sv."id" = t."servidor_virtual_id"`,
    columnas: Prisma.sql`
      t."nombre" AS nombre, t."proyecto_id" AS proyecto_id, p."nombre" AS proyecto,
      e."motor" AS motor, e."version" AS version,
      t."servidor_virtual_id" AS servidor_virtual_id, sv."nombre" AS servidor_virtual,
      e."estado_respaldo_id" AS estado_respaldo_id, er."nombre" AS estado_respaldo,
      t."criticidad_id" AS criticidad_id, c."nombre" AS criticidad,
      to_char(t."fecha_vencimiento", 'YYYY-MM-DD') AS fecha_vencimiento`,
    buscar: [
      Prisma.sql`t."nombre"`,
      Prisma.sql`p."nombre"`,
      Prisma.sql`e."motor"`,
      Prisma.sql`sv."nombre"`,
      Prisma.sql`e."usuario_bd"`,
    ],
    orden: {
      nombre: texto(Prisma.sql`t."nombre"`),
      proyecto: texto(Prisma.sql`p."nombre"`),
      motor: texto(Prisma.sql`e."motor"`),
      version: texto(Prisma.sql`e."version"`),
      servidor_virtual: texto(Prisma.sql`sv."nombre"`),
      estado_respaldo: texto(Prisma.sql`er."nombre"`),
      estado: Prisma.sql`t."estado"::text`,
      fecha_vencimiento: Prisma.sql`t."fecha_vencimiento"`,
    },
    filtros: {
      proyecto_id: Prisma.sql`t."proyecto_id"`,
      estado_respaldo_id: Prisma.sql`e."estado_respaldo_id"`,
      criticidad_id: Prisma.sql`t."criticidad_id"`,
      servidor_virtual_id: Prisma.sql`t."servidor_virtual_id"`,
    },
  },

  servidor_virtual: {
    from: Prisma.sql`servidor_virtual t
      JOIN host_fisico h ON h."id" = t."host_fisico_id"
      LEFT JOIN ip i ON i."id" = t."ip_id"
      LEFT JOIN sistema_operativo so ON so."id" = t."sistema_operativo_id"`,
    columnas: Prisma.sql`
      t."nombre" AS nombre, t."cpu" AS cpu, t."memoria_gb"::float8 AS memoria_gb,
      t."num_discos" AS num_discos, t."espacio_disco_gb"::float8 AS espacio_disco_gb,
      t."sistema_operativo_id" AS sistema_operativo_id, so."nombre" AS sistema_operativo,
      t."host_fisico_id" AS host_fisico_id, h."nombre" AS host_fisico,
      t."ip_id" AS ip_id, i."direccion" AS ip,
      t."migrar_nube" AS migrar_nube, t."convertir_contenedor" AS convertir_contenedor,
      (SELECT count(*)::int FROM servicio s WHERE s."servidor_virtual_id" = t."id" AND s."eliminado_en" IS NULL) AS servicios,
      to_char(t."fecha_vencimiento", 'YYYY-MM-DD') AS fecha_vencimiento`,
    buscar: [
      Prisma.sql`t."nombre"`,
      Prisma.sql`i."direccion"`,
      Prisma.sql`h."nombre"`,
      Prisma.sql`so."nombre"`,
    ],
    orden: {
      nombre: texto(Prisma.sql`t."nombre"`),
      ip: Prisma.sql`i."direccion"::inet`,
      host_fisico: texto(Prisma.sql`h."nombre"`),
      sistema_operativo: texto(Prisma.sql`so."nombre"`),
      cpu: Prisma.sql`t."cpu"`,
      memoria_gb: Prisma.sql`t."memoria_gb"`,
      servicios: Prisma.sql`(SELECT count(*) FROM servicio s WHERE s."servidor_virtual_id" = t."id" AND s."eliminado_en" IS NULL)`,
      estado: Prisma.sql`t."estado"::text`,
      fecha_vencimiento: Prisma.sql`t."fecha_vencimiento"`,
    },
    filtros: {
      host_fisico_id: Prisma.sql`t."host_fisico_id"`,
      sistema_operativo_id: Prisma.sql`t."sistema_operativo_id"`,
    },
  },
};
