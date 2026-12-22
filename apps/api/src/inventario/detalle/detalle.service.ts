import { Injectable, NotFoundException } from '@nestjs/common';
import {
  TOPE_RELACION,
  type DetalleRespuesta,
  type EntidadListado,
  type GrupoRelacion,
  type RelacionRegistro,
  type RespaldoDetalle,
  type ValorDato,
} from '@inventario/shared';
import { contextOf } from '../../auth/current-user.js';
import type { SessionUser } from '../../auth/session.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import { TransactionService } from '../../prisma/transaction.service.js';
import { pendientesDe } from '../campos-pendientes.js';
import { NOT_FOUND } from './detalle.dto.js';
import { DEFINICIONES_DETALLE } from './detalle.registry.js';

// What the row has apart from `datos`: the envelope of the answer.
interface Fila {
  id: number;
  estado: 'activo' | 'inactivo';
  eliminado: boolean;
  titulo: string;
  pendientes: string[];
  notas: string | null;
  creado_en: Date;
  creado_por: string | null;
  actualizado_en: Date;
  actualizado_por: string | null;
  eliminado_en: Date | null;
  eliminado_por: string | null;
  [columna: string]: ValorDato | Date | string[];
}

const ENVOLTURA = new Set([
  'id',
  'estado',
  'eliminado',
  'titulo',
  'pendientes',
  'notas',
  'creado_en',
  'creado_por',
  'actualizado_en',
  'actualizado_por',
  'eliminado_en',
  'eliminado_por',
]);

// The detail of a record of the inventory (HU-17, D-118). It runs in the transaction of `TransactionService`, with the
// role of the person, so what the database does not let them read does not come out (D-97); the controller already
// asks for DBA or administrador. A record that is eliminated is still read: it says so (D-57).
@Injectable()
export class DetalleService {
  constructor(private readonly transaction: TransactionService) {}

  async get(actor: SessionUser, entidad: EntidadListado, id: number): Promise<DetalleRespuesta> {
    const definicion = DEFINICIONES_DETALLE[entidad];

    return this.transaction.run(contextOf(actor), async (tx) => {
      const filas = await tx.$queryRaw<Fila[]>(Prisma.sql`
        SELECT t."id" AS id, t."estado"::text AS estado, (t."eliminado_en" IS NOT NULL) AS eliminado,
               ${definicion.titulo} AS titulo, ${pendientesDe(entidad)} AS pendientes, t."notas" AS notas,
               t."creado_en" AS creado_en, uc."nombre_completo" AS creado_por,
               t."actualizado_en" AS actualizado_en, ua."nombre_completo" AS actualizado_por,
               t."eliminado_en" AS eliminado_en, ue."nombre_completo" AS eliminado_por,
               ${definicion.columnas}
          FROM ${definicion.from}
          LEFT JOIN usuario uc ON uc."id" = t."creado_por_id"
          LEFT JOIN usuario ua ON ua."id" = t."actualizado_por_id"
          LEFT JOIN usuario ue ON ue."id" = t."eliminado_por_id"
         WHERE t."id" = ${id}::int`);
      const fila = filas[0];
      if (fila === undefined) throw new NotFoundException(NOT_FOUND);

      const datos: Record<string, ValorDato> = {};
      for (const [clave, valor] of Object.entries(fila)) {
        if (!ENVOLTURA.has(clave)) datos[clave] = valor as ValorDato;
      }

      const relaciones: Record<string, GrupoRelacion> = {};
      for (const [clave, consulta] of Object.entries(definicion.relaciones)) {
        const origen = consulta(id);
        const [{ total }] = await tx.$queryRaw<{ total: number }[]>(
          Prisma.sql`SELECT count(*)::int AS total FROM (${origen}) r`,
        );
        const registros = await tx.$queryRaw<RelacionRegistro[]>(Prisma.sql`
          SELECT r.entidad, r.id, r.nombre, r.eliminado
            FROM (${origen}) r
           ORDER BY r.orden, r.id
           LIMIT ${TOPE_RELACION}::int`);
        relaciones[clave] = { total, registros };
      }

      // The respaldos are not records with a screen: they come inside the detail of their base de datos (HU-13)
      const respaldos =
        entidad === 'base_datos'
          ? await tx.$queryRaw<RespaldoDetalle[]>(Prisma.sql`
              SELECT r."id" AS id, r."nombre" AS nombre, r."ubicacion" AS ubicacion, r."ruta" AS ruta,
                     r."frecuencia" AS frecuencia, r."notas" AS notas
                FROM respaldo_base_datos r
               WHERE r."base_datos_id" = ${id}::int AND r."eliminado_en" IS NULL
               ORDER BY normalizar_texto(coalesce(r."nombre", '')), r."id"`)
          : undefined;

      // The solicitud it was created for (HU-52): the proyecto points to it; a servicio, through its tarjeta
      const origen =
        entidad === 'proyecto'
          ? Prisma.sql`SELECT s."id" AS id, s."folio" AS folio FROM proyecto p
              JOIN solicitud s ON s."id" = p."solicitud_origen_id" WHERE p."id" = ${id}::int`
          : entidad === 'aplicacion' || entidad === 'api' || entidad === 'base_datos'
            ? Prisma.sql`SELECT s."id" AS id, s."folio" AS folio FROM elemento_solicitado e
                JOIN solicitud s ON s."id" = e."solicitud_id" WHERE e."servicio_id" = ${id}::int`
            : undefined;
      const solicitudOrigen = origen
        ? ((await tx.$queryRaw<{ id: number; folio: string }[]>(origen))[0] ?? null)
        : undefined;

      return {
        entidad,
        id: fila.id,
        titulo: fila.titulo,
        estado: fila.estado,
        eliminado: fila.eliminado,
        datos,
        pendientes: fila.pendientes,
        relaciones,
        ...(respaldos !== undefined && { respaldos }),
        ...(solicitudOrigen !== undefined && { solicitudOrigen }),
        notas: fila.notas,
        creadoEn: fila.creado_en.toISOString(),
        creadoPor: fila.creado_por,
        actualizadoEn: fila.actualizado_en.toISOString(),
        actualizadoPor: fila.actualizado_por,
        eliminadoEn: fila.eliminado_en?.toISOString() ?? null,
        eliminadoPor: fila.eliminado_por,
      };
    });
  }
}
