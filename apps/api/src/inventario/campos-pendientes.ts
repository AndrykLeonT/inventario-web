import type { EntidadListado } from '@inventario/shared';
import { Prisma } from '../generated/prisma/client.js';

// The fields that a record of the inventory is expected to have (HU-18, D-119; `docs/12-atributos.md`, «Campos
// esperados por entidad»). A record with one of them empty has «campos pendientes». It is calculated when the record
// is read and never stored. The listing, the detail and, later, the panel of incomplete records (H8) take it from here.
//
// Each condition is true when the field is MISSING, written against the tables as the registries of the listing and of
// the detail join them (`t`, and for the IP `ta`, `sv` and `h`). An empty text or one of only spaces is missing; a
// zero is not: it is a value.

export interface CampoEsperado {
  /** What the API answers (`cpu`, `asignada_a`); the screen writes the label. */
  clave: string;
  /** SQL boolean: true when the field is missing. */
  falta: Prisma.Sql;
}

const vacio = (columna: Prisma.Sql) => Prisma.sql`nullif(btrim(${columna}), '') IS NULL`;

// The virtual server of a servicio is expected when it is deployed in containers or standalone; Serverless and PaaS have
// none (D-29). The type of deployment is recognized by how its normalized name starts, because the values of the catalog carry a detail
// («Contenedores (Docker/K8s)», «Standalone (VM/Físico)»); `d` is `despliegue`.
const faltaServidor = Prisma.sql`(t."servidor_virtual_id" IS NULL
  AND (normalizar_texto(d."nombre") LIKE 'contenedores%' OR normalizar_texto(d."nombre") LIKE 'standalone%'))`;

export const CAMPOS_PENDIENTES: Record<EntidadListado, CampoEsperado[]> = {
  // `forti_id` is mandatory, so there is nothing to expect.
  red: [],
  vlan: [{ clave: 'segmento_cidr', falta: vacio(Prisma.sql`t."segmento_cidr"`) }],
  ip: [
    { clave: 'nombre', falta: vacio(Prisma.sql`t."nombre"`) },
    // The type of assignment is a value of a catalog, so it is compared by name with `normalizar_texto` (no capitals,
    // accents or spaces: «Servidor virtual» is `servidorvirtual`, «Host físico» is `hostfisico`): an IP
    // of type «Servidor virtual» or «Host físico» has to be in an equipment of that kind (RF-INV-10). If the catalog
    // value is renamed this rule stops applying.
    {
      clave: 'asignada_a',
      falta: Prisma.sql`(
        (normalizar_texto(ta."nombre") = 'servidorvirtual' AND sv."id" IS NULL)
        OR (normalizar_texto(ta."nombre") = 'hostfisico' AND h."id" IS NULL))`,
    },
  ],
  host_fisico: [
    { clave: 'descripcion', falta: vacio(Prisma.sql`t."descripcion"`) },
    { clave: 'ip', falta: Prisma.sql`t."ip_id" IS NULL` },
  ],
  servidor_virtual: [
    { clave: 'cpu', falta: Prisma.sql`t."cpu" IS NULL` },
    { clave: 'memoria_gb', falta: Prisma.sql`t."memoria_gb" IS NULL` },
    { clave: 'sistema_operativo', falta: Prisma.sql`t."sistema_operativo_id" IS NULL` },
    { clave: 'ip', falta: Prisma.sql`t."ip_id" IS NULL` },
  ],
  proyecto: [{ clave: 'area', falta: Prisma.sql`t."area_id" IS NULL` }],
  aplicacion: [
    { clave: 'criticidad', falta: Prisma.sql`t."criticidad_id" IS NULL` },
    { clave: 'tipo_componente', falta: Prisma.sql`e."tipo_componente_id" IS NULL` },
    { clave: 'arquitectura', falta: Prisma.sql`e."arquitectura_id" IS NULL` },
    { clave: 'despliegue', falta: Prisma.sql`e."despliegue_id" IS NULL` },
    { clave: 'lenguaje_framework', falta: vacio(Prisma.sql`e."lenguaje_framework"`) },
    { clave: 'es_propia', falta: Prisma.sql`e."es_propia" IS NULL` },
    { clave: 'propietario', falta: vacio(Prisma.sql`e."propietario"`) },
    { clave: 'host_fqdn', falta: vacio(Prisma.sql`e."host_fqdn"`) },
    { clave: 'servidor_virtual', falta: faltaServidor },
  ],
  api: [
    { clave: 'criticidad', falta: Prisma.sql`t."criticidad_id" IS NULL` },
    { clave: 'estilo', falta: Prisma.sql`e."estilo_id" IS NULL` },
    { clave: 'version_api', falta: vacio(Prisma.sql`e."version_api"`) },
    { clave: 'despliegue', falta: Prisma.sql`e."despliegue_id" IS NULL` },
    { clave: 'lenguaje_framework', falta: vacio(Prisma.sql`e."lenguaje_framework"`) },
    { clave: 'propietario', falta: vacio(Prisma.sql`e."propietario"`) },
    { clave: 'servidor_virtual', falta: faltaServidor },
  ],
  // A base de datos has no despliegue, so its virtual server is not expected (D-127)
  base_datos: [
    { clave: 'criticidad', falta: Prisma.sql`t."criticidad_id" IS NULL` },
    { clave: 'motor', falta: vacio(Prisma.sql`e."motor"`) },
    { clave: 'version', falta: vacio(Prisma.sql`e."version"`) },
    { clave: 'en_contenedor', falta: Prisma.sql`e."en_contenedor" IS NULL` },
    { clave: 'puerto', falta: vacio(Prisma.sql`e."puerto"`) },
    { clave: 'estado_respaldo', falta: Prisma.sql`e."estado_respaldo_id" IS NULL` },
  ],
};

/** The keys of what is missing, as a column `text[]` (empty when the record is complete). */
export function pendientesDe(entidad: EntidadListado): Prisma.Sql {
  const campos = CAMPOS_PENDIENTES[entidad];
  if (campos.length === 0) return Prisma.sql`ARRAY[]::text[]`;
  const faltan = campos.map((c) => Prisma.sql`CASE WHEN ${c.falta} THEN ${c.clave}::text END`);
  return Prisma.sql`array_remove(ARRAY[${Prisma.join(faltan, ', ')}], NULL)`;
}

/** True when the record is missing at least one expected field: the condition of the filter. */
export function faltaAlguno(entidad: EntidadListado): Prisma.Sql {
  const campos = CAMPOS_PENDIENTES[entidad];
  if (campos.length === 0) return Prisma.sql`false`;
  return Prisma.sql`(${Prisma.join(
    campos.map((c) => c.falta),
    ' OR ',
  )})`;
}
