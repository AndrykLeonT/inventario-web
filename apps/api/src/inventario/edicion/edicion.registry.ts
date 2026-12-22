import type { EntidadEdicion } from '@inventario/shared';
import { Prisma } from '../../generated/prisma/client.js';

// The query that gives each type its form values (HU-49): one row with `eliminado`, `actualizado_en` (in milliseconds,
// UTC, what the save is compared with) and `valores`, a JSON with the names of the alta. What is chosen from a list comes
// as `{ id, valor }`, like the suggestions that the form already uses; what is empty comes as null.
const ACTUALIZADO = Prisma.sql`to_char(t."actualizado_en" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
const eliminado = Prisma.sql`(t."eliminado_en" IS NOT NULL)`;

/** The value that a list gives: its id and the name that is shown. */
const elegido = (id: Prisma.Sql, valor: Prisma.Sql) =>
  Prisma.sql`jsonb_build_object('id', ${id}, 'valor', ${valor})`;

/** A value of a list that may be empty: null when the record has none (`id` is null with the LEFT JOIN). */
const opcional = (id: Prisma.Sql, valor: Prisma.Sql) =>
  Prisma.sql`CASE WHEN ${id} IS NULL THEN NULL ELSE ${elegido(id, valor)} END`;

/**
 * The servicios that a servicio points to (what it consumes or queries), as a list of `{ id, valor }` with the proyecto
 * after the name; the ones that are eliminated are left out, like in the detail.
 */
const destinos = (tipos: string[]) => Prisma.sql`
  COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', x."id", 'valor', x."nombre" || ' · ' || p."nombre")
                     ORDER BY x."nombre", x."id")
      FROM servicio_relacion r
      JOIN servicio x ON x."id" = r."destino_id"
      JOIN proyecto p ON p."id" = x."proyecto_id"
     WHERE r."origen_id" = t."id" AND x."eliminado_en" IS NULL AND x."tipo"::text = ANY(${tipos}::text[])
  ), '[]'::jsonb)`;

/** What an aplicación and an API ask in common, and then what each one adds (`propio`). */
const servicio = (id: number, tipo: 'aplicacion' | 'api') => Prisma.sql`
    SELECT ${eliminado} AS eliminado, ${ACTUALIZADO} AS actualizado_en,
           jsonb_build_object(
             'nombre', t."nombre",
             'proyectoId', ${elegido(Prisma.sql`p."id"`, Prisma.sql`p."nombre"`)},
             'criticidad', ${opcional(Prisma.sql`cr."id"`, Prisma.sql`cr."nombre"`)},
             'despliegue', ${opcional(Prisma.sql`de."id"`, Prisma.sql`de."nombre"`)},
             'lenguajeFramework', e."lenguaje_framework",
             'versionLenguaje', e."version_lenguaje",
             'repositorio', e."repositorio",
             'propietario', e."propietario",
             'servidorVirtualId', ${opcional(Prisma.sql`sv."id"`, Prisma.sql`sv."nombre"`)},
             'fechaVencimiento', to_char(t."fecha_vencimiento", 'YYYY-MM-DD'),
             'consume', ${destinos(['aplicacion', 'api'])},
             'consulta', ${destinos(['base_datos'])},
             'notas', t."notas") ||
           ${
             tipo === 'aplicacion'
               ? Prisma.sql`jsonb_build_object(
             'tipoComponente', ${opcional(Prisma.sql`tc."id"`, Prisma.sql`tc."nombre"`)},
             'arquitectura', ${opcional(Prisma.sql`ar."id"`, Prisma.sql`ar."nombre"`)},
             'esPropia', e."es_propia",
             'hostFqdn', e."host_fqdn")`
               : Prisma.sql`jsonb_build_object(
             'estilo', ${opcional(Prisma.sql`es."id"`, Prisma.sql`es."nombre"`)},
             'versionApi', e."version_api")`
           } AS valores
      FROM servicio t
      JOIN ${tipo === 'aplicacion' ? Prisma.sql`aplicacion` : Prisma.sql`api`} e ON e."servicio_id" = t."id"
      JOIN proyecto p ON p."id" = t."proyecto_id"
      LEFT JOIN criticidad cr ON cr."id" = t."criticidad_id"
      LEFT JOIN despliegue de ON de."id" = e."despliegue_id"
      LEFT JOIN servidor_virtual sv ON sv."id" = t."servidor_virtual_id"
      ${
        tipo === 'aplicacion'
          ? Prisma.sql`LEFT JOIN tipo_componente tc ON tc."id" = e."tipo_componente_id"
      LEFT JOIN arquitectura ar ON ar."id" = e."arquitectura_id"`
          : Prisma.sql`LEFT JOIN estilo_api es ON es."id" = e."estilo_id"`
      }
     WHERE t."id" = ${id}::int AND t."tipo"::text = ${tipo}`;

/** A base de datos with its respaldos (the ones that are not eliminated, in the order they were added). */
const baseDatos = (id: number) => Prisma.sql`
    SELECT ${eliminado} AS eliminado, ${ACTUALIZADO} AS actualizado_en,
           jsonb_build_object(
             'nombre', t."nombre",
             'proyectoId', ${elegido(Prisma.sql`p."id"`, Prisma.sql`p."nombre"`)},
             'criticidad', ${opcional(Prisma.sql`cr."id"`, Prisma.sql`cr."nombre"`)},
             'servidorVirtualId', ${opcional(Prisma.sql`sv."id"`, Prisma.sql`sv."nombre"`)},
             'fechaVencimiento', to_char(t."fecha_vencimiento", 'YYYY-MM-DD'),
             'motor', e."motor",
             'version', e."version",
             'puerto', e."puerto",
             'enContenedor', e."en_contenedor",
             'rutaServidor', e."ruta_servidor",
             'usuarioBd', e."usuario_bd",
             'estadoRespaldo', ${opcional(Prisma.sql`er."id"`, Prisma.sql`er."nombre"`)},
             'respaldos', COALESCE((
               SELECT jsonb_agg(jsonb_build_object('id', r."id", 'nombre', r."nombre", 'ubicacion', r."ubicacion",
                                                   'ruta', r."ruta", 'frecuencia', r."frecuencia", 'notas', r."notas")
                                ORDER BY r."id")
                 FROM respaldo_base_datos r
                WHERE r."base_datos_id" = t."id" AND r."eliminado_en" IS NULL), '[]'::jsonb),
             'notas', t."notas") AS valores
      FROM servicio t
      JOIN base_datos e ON e."servicio_id" = t."id"
      JOIN proyecto p ON p."id" = t."proyecto_id"
      LEFT JOIN criticidad cr ON cr."id" = t."criticidad_id"
      LEFT JOIN servidor_virtual sv ON sv."id" = t."servidor_virtual_id"
      LEFT JOIN estado_respaldo er ON er."id" = e."estado_respaldo_id"
     WHERE t."id" = ${id}::int AND t."tipo"::text = 'base_datos'`;

export const LECTURAS_EDICION: Record<EntidadEdicion, (id: number) => Prisma.Sql> = {
  base_datos: baseDatos,
  aplicacion: (id) => servicio(id, 'aplicacion'),
  api: (id) => servicio(id, 'api'),
  proyecto: (id) => Prisma.sql`
    SELECT ${eliminado} AS eliminado, ${ACTUALIZADO} AS actualizado_en,
           jsonb_build_object(
             'nombre', t."nombre",
             'descripcion', t."descripcion",
             'dependencia', ${elegido(Prisma.sql`d."id"`, Prisma.sql`d."nombre"`)},
             'area', ${opcional(Prisma.sql`a."id"`, Prisma.sql`a."nombre"`)},
             'fechaVencimiento', to_char(t."fecha_vencimiento", 'YYYY-MM-DD'),
             'notas', t."notas") AS valores
      FROM proyecto t JOIN dependencia d ON d."id" = t."dependencia_id"
           LEFT JOIN area a ON a."id" = t."area_id"
     WHERE t."id" = ${id}::int`,
  red: (id) => Prisma.sql`
    SELECT ${eliminado} AS eliminado, ${ACTUALIZADO} AS actualizado_en,
           jsonb_build_object(
             'nombre', t."nombre",
             'forti', ${elegido(Prisma.sql`f."id"`, Prisma.sql`f."nombre"`)},
             'descripcion', t."descripcion",
             'segmentoCidr', t."segmento_cidr",
             'notas', t."notas") AS valores
      FROM red t JOIN forti f ON f."id" = t."forti_id"
     WHERE t."id" = ${id}::int`,
  vlan: (id) => Prisma.sql`
    SELECT ${eliminado} AS eliminado, ${ACTUALIZADO} AS actualizado_en,
           jsonb_build_object(
             'nombre', t."nombre",
             'forti', ${elegido(Prisma.sql`f."id"`, Prisma.sql`f."nombre"`)},
             'redId', ${elegido(Prisma.sql`r."id"`, Prisma.sql`r."nombre"`)},
             'descripcion', t."descripcion",
             'segmentoCidr', t."segmento_cidr",
             'puertaEnlace', t."puerta_enlace",
             'fechaVencimiento', to_char(t."fecha_vencimiento", 'YYYY-MM-DD'),
             'notas', t."notas") AS valores
      FROM vlan t JOIN forti f ON f."id" = t."forti_id" JOIN red r ON r."id" = t."red_id"
     WHERE t."id" = ${id}::int`,
  ip: (id) => Prisma.sql`
    SELECT ${eliminado} AS eliminado, ${ACTUALIZADO} AS actualizado_en,
           jsonb_build_object(
             'direccion', t."direccion",
             'vlanId', ${elegido(Prisma.sql`v."id"`, Prisma.sql`v."nombre"`)},
             'nombre', t."nombre",
             'tipoAsignacion', ${elegido(Prisma.sql`ta."id"`, Prisma.sql`ta."nombre"`)},
             'fechaVencimiento', to_char(t."fecha_vencimiento", 'YYYY-MM-DD'),
             'notas', t."notas") AS valores
      FROM ip t JOIN vlan v ON v."id" = t."vlan_id"
           JOIN tipo_asignacion_ip ta ON ta."id" = t."tipo_asignacion_id"
     WHERE t."id" = ${id}::int`,
  host_fisico: (id) => Prisma.sql`
    SELECT ${eliminado} AS eliminado, ${ACTUALIZADO} AS actualizado_en,
           jsonb_build_object(
             'nombre', t."nombre",
             'descripcion', t."descripcion",
             'ipId', ${opcional(Prisma.sql`i."id"`, Prisma.sql`i."direccion"`)},
             'ubicacion', t."ubicacion",
             'notas', t."notas") AS valores
      FROM host_fisico t LEFT JOIN ip i ON i."id" = t."ip_id"
     WHERE t."id" = ${id}::int`,
  servidor_virtual: (id) => Prisma.sql`
    SELECT ${eliminado} AS eliminado, ${ACTUALIZADO} AS actualizado_en,
           jsonb_build_object(
             'nombre', t."nombre",
             'cpu', t."cpu",
             'memoriaGb', t."memoria_gb",
             'numDiscos', t."num_discos",
             'espacioDiscoGb', t."espacio_disco_gb",
             'sistemaOperativo', ${opcional(Prisma.sql`so."id"`, Prisma.sql`so."nombre"`)},
             'versionDocker', ${opcional(Prisma.sql`vd."id"`, Prisma.sql`vd."nombre"`)},
             'versionCompose', ${opcional(Prisma.sql`vc."id"`, Prisma.sql`vc."nombre"`)},
             'hostFisicoId', ${elegido(Prisma.sql`h."id"`, Prisma.sql`h."nombre"`)},
             'ipId', ${opcional(Prisma.sql`i."id"`, Prisma.sql`i."direccion"`)},
             'migrarNube', t."migrar_nube",
             'convertirContenedor', t."convertir_contenedor",
             'fechaVencimiento', to_char(t."fecha_vencimiento", 'YYYY-MM-DD'),
             'notas', t."notas") AS valores
      FROM servidor_virtual t JOIN host_fisico h ON h."id" = t."host_fisico_id"
           LEFT JOIN sistema_operativo so ON so."id" = t."sistema_operativo_id"
           LEFT JOIN version_docker vd ON vd."id" = t."version_docker_id"
           LEFT JOIN version_compose vc ON vc."id" = t."version_compose_id"
           LEFT JOIN ip i ON i."id" = t."ip_id"
     WHERE t."id" = ${id}::int`,
};
