import type { EntidadListado } from '@inventario/shared';
import { Prisma } from '../../generated/prisma/client.js';

// The history of a record of the inventory (HU-19): where each kind keeps its rows and how a field that points to
// another record is said in words. Like the registries of the listing and of the detail, it is the only place that
// knows the tables, and everything here is written by us: the client only sends the entity and the id.

/** The table of the kind, which is also what `historial_cambios.tabla` says. */
export const TABLA_HISTORIAL: Record<EntidadListado, Prisma.Sql> = {
  red: Prisma.sql`red`,
  vlan: Prisma.sql`vlan`,
  ip: Prisma.sql`ip`,
  host_fisico: Prisma.sql`host_fisico`,
  servidor_virtual: Prisma.sql`servidor_virtual`,
  proyecto: Prisma.sql`proyecto`,
  // The row of an aplicacion or an API is one of `servicio` (HU-12)
  aplicacion: Prisma.sql`servicio`,
  api: Prisma.sql`servicio`,
  base_datos: Prisma.sql`servicio`,
};

/** What makes a row of `TABLA_HISTORIAL` a record of the kind, when the table holds more than one kind. */
export const FILTRO_HISTORIAL: Partial<Record<EntidadListado, Prisma.Sql>> = {
  aplicacion: Prisma.sql`"tipo" = 'aplicacion'`,
  api: Prisma.sql`"tipo" = 'api'`,
  base_datos: Prisma.sql`"tipo" = 'base_datos'`,
};

/**
 * The tables that the triggers write under for a record of the kind (`historial_cambios.tabla`). An aplicacion or an API
 * is two rows with the same id: the common one (`servicio`) and its extension, saved with the same `cambio_id` (D-84,
 * D-95), so its history is both. The rest are one table with the name of the kind.
 */
export const TABLAS_DEL_HISTORIAL: Record<EntidadListado, readonly string[]> = {
  red: ['red'],
  vlan: ['vlan'],
  ip: ['ip'],
  host_fisico: ['host_fisico'],
  servidor_virtual: ['servidor_virtual'],
  proyecto: ['proyecto'],
  aplicacion: ['servicio', 'aplicacion'],
  api: ['servicio', 'api'],
  base_datos: ['servicio', 'base_datos'],
};

/** The name that a record is known by, from its ids: `id` and `texto`. */
type Nombrar = (ids: number[]) => Prisma.Sql;

const nombres =
  (tabla: Prisma.Sql, columna: Prisma.Sql = Prisma.sql`nombre`): Nombrar =>
  (ids) =>
    Prisma.sql`SELECT "id", ${columna}::text AS texto FROM ${tabla} WHERE "id" = ANY(${ids}::int[])`;

const forti = nombres(Prisma.sql`forti`);
const red = nombres(Prisma.sql`red`);
const vlan = nombres(Prisma.sql`vlan`);
const ip = nombres(Prisma.sql`ip`, Prisma.sql`"direccion"`);
const hostFisico = nombres(Prisma.sql`host_fisico`);
const proyecto = nombres(Prisma.sql`proyecto`);
const servidorVirtual = nombres(Prisma.sql`servidor_virtual`);

/**
 * The fields of each kind whose value is the id of another record. The history keeps the id (it is what the row
 * pointed to then); the screen should read the name. The other fields are said as they are.
 */
export const CAMPOS_ENLAZADOS: Record<EntidadListado, Record<string, Nombrar>> = {
  red: { forti_id: forti },
  vlan: { red_id: red, forti_id: forti },
  ip: { vlan_id: vlan, tipo_asignacion_id: nombres(Prisma.sql`tipo_asignacion_ip`) },
  host_fisico: { ip_id: ip },
  servidor_virtual: {
    host_fisico_id: hostFisico,
    ip_id: ip,
    sistema_operativo_id: nombres(Prisma.sql`sistema_operativo`),
    version_docker_id: nombres(Prisma.sql`version_docker`),
    version_compose_id: nombres(Prisma.sql`version_compose`),
  },
  proyecto: {
    dependencia_id: nombres(Prisma.sql`dependencia`),
    area_id: nombres(Prisma.sql`area`),
  },
  aplicacion: {
    proyecto_id: proyecto,
    servidor_virtual_id: servidorVirtual,
    criticidad_id: nombres(Prisma.sql`criticidad`),
    tipo_componente_id: nombres(Prisma.sql`tipo_componente`),
    arquitectura_id: nombres(Prisma.sql`arquitectura`),
    despliegue_id: nombres(Prisma.sql`despliegue`),
  },
  api: {
    proyecto_id: proyecto,
    servidor_virtual_id: servidorVirtual,
    criticidad_id: nombres(Prisma.sql`criticidad`),
    estilo_id: nombres(Prisma.sql`estilo_api`),
    despliegue_id: nombres(Prisma.sql`despliegue`),
  },
  base_datos: {
    proyecto_id: proyecto,
    servidor_virtual_id: servidorVirtual,
    criticidad_id: nombres(Prisma.sql`criticidad`),
    estado_respaldo_id: nombres(Prisma.sql`estado_respaldo`),
  },
};
