// Columns that rol_programador may read (db/03_roles.sql, section 5). Its permissions are per COLUMN, so a
// query without `select` asks for every column and the database rejects it with "permission denied".
// Every query of the programador on these tables must use the constant of the table:
//
//   tx.solicitud.findMany({ select: solicitudProgramadorSelect })
//
// test/programador-select.spec.ts compares each constant with what the database really allows, so a change
// in db/03 that is not reflected here (or the other way round) fails `pnpm verify`.
// The rows it can see are cut by RLS: own solicitudes, services created for its tarjetas, and so on.
import type { Prisma } from '../generated/prisma/client.js';

export const solicitudProgramadorSelect = {
  id: true,
  folio: true,
  num_oficio: true,
  fecha_oficio: true,
  proyecto_id: true,
  proyecto_nuevo_nombre: true,
  dependencia_id: true,
  dependencia_texto: true,
  area_id: true,
  area_texto: true,
  responsable: true,
  comentarios_adicionales: true,
  // `notas` is internal to the department and is never in this list.
  estado: true,
  asignado_a_id: true,
  cerrada_en: true,
  version: true,
  creado_en: true,
  creado_por_id: true,
  actualizado_en: true,
  actualizado_por_id: true,
  clave_envio: true,
} satisfies Prisma.solicitudSelect;

/** Only id and name: every programador sees the names of all the projects (D-90). */
export const proyectoProgramadorSelect = {
  id: true,
  nombre: true,
} satisfies Prisma.proyectoSelect;

/** What it sees of each service created for one of its tarjetas. */
export const servicioProgramadorSelect = {
  id: true,
  tipo: true,
  nombre: true,
  proyecto_id: true,
  servidor_virtual_id: true,
  estado: true,
} satisfies Prisma.servicioSelect;

export const servidorVirtualProgramadorSelect = {
  id: true,
  nombre: true,
  ip_id: true,
} satisfies Prisma.servidor_virtualSelect;

export const ipProgramadorSelect = {
  id: true,
  direccion: true,
} satisfies Prisma.ipSelect;

/** Name of the person in charge, and "Mi cuenta". Never the password hash. */
export const usuarioProgramadorSelect = {
  id: true,
  nombre_completo: true,
} satisfies Prisma.usuarioSelect;

/** Table → allowed columns. Used by the test that checks them against the database. */
export const PROGRAMADOR_SELECTS = {
  solicitud: solicitudProgramadorSelect,
  proyecto: proyectoProgramadorSelect,
  servicio: servicioProgramadorSelect,
  servidor_virtual: servidorVirtualProgramadorSelect,
  ip: ipProgramadorSelect,
  usuario: usuarioProgramadorSelect,
} as const;
