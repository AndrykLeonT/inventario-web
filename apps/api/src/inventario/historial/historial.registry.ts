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
};
