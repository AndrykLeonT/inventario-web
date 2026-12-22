import { Injectable } from '@nestjs/common';
import {
  ESTADOS_CERRADOS,
  TAMANO_TODOS,
  TAMANOS_PAGINA,
  timeLocal,
  todayLocal,
  TOPE_TODOS,
  type BandejaConsulta,
  type BandejaOpciones,
  type BandejaRespuesta,
} from '@inventario/shared';
import { contextOf } from '../../auth/current-user.js';
import type { SessionUser } from '../../auth/session.service.js';
import { TransactionService, type Tx } from '../../prisma/transaction.service.js';
import type { SolicitudScope } from '../solicitud-access.service.js';

// The tray of the administrador (HU-26, D-141). Which rows may come is the access policy's (`scope`) and RLS's; here
// they are filtered, ordered (the newest first) and paged. Never the Notas.
@Injectable()
export class SolicitudBandejaService {
  constructor(private readonly transaction: TransactionService) {}

  list(
    actor: SessionUser,
    scope: SolicitudScope['where'],
    consulta: BandejaConsulta,
    /** Only the closed ones, by the day they were closed (HU-33). */
    archivo = false,
    /** Exporting (HU-36): every row that matches, up to this many. */
    limite?: number,
  ): Promise<BandejaRespuesta> {
    const tamano = consulta.tamano ?? TAMANOS_PAGINA[0];
    const take = limite ?? (tamano === TAMANO_TODOS ? TOPE_TODOS : tamano);
    const pagina = tamano === TAMANO_TODOS || limite !== undefined ? 1 : (consulta.pagina ?? 1);
    return this.transaction.run(contextOf(actor), async (tx) => {
      const ids = await this.porTexto(tx, consulta, archivo);
      const where = {
        AND: [
          scope,
          archivo ? { estado: { in: [...ESTADOS_CERRADOS] } } : {},
          {
            ...(consulta.estado && { estado: consulta.estado }),
            ...(consulta.encargado && { asignado_a_id: consulta.encargado }),
            ...(consulta.programador && { creado_por_id: consulta.programador }),
            ...(ids && { id: { in: ids } }),
          },
        ],
      };
      const total = await tx.solicitud.count({ where });
      const filas = await tx.solicitud.findMany({
        where,
        orderBy: [archivo ? { cerrada_en: 'desc' } : { creado_en: 'desc' }, { id: 'desc' }],
        skip: (pagina - 1) * take,
        take,
        select: {
          id: true,
          folio: true,
          num_oficio: true,
          proyecto_nuevo_nombre: true,
          estado: true,
          version: true,
          asignado_a_id: true,
          creado_en: true,
          cerrada_en: true,
          proyecto_solicitud_proyecto_idToproyecto: { select: { nombre: true } },
          usuario_solicitud_asignado_a_idTousuario: { select: { nombre_completo: true } },
          usuario_solicitud_creado_por_idTousuario: { select: { nombre_completo: true } },
        },
      });
      return {
        filas: filas.map((fila) => ({
          id: fila.id,
          folio: fila.folio,
          proyecto:
            fila.proyecto_solicitud_proyecto_idToproyecto?.nombre ??
            fila.proyecto_nuevo_nombre ??
            '',
          programador: fila.usuario_solicitud_creado_por_idTousuario.nombre_completo,
          numOficio: fila.num_oficio,
          fecha: todayLocal(fila.creado_en),
          hora: timeLocal(fila.creado_en),
          estado: fila.estado,
          encargado: fila.usuario_solicitud_asignado_a_idTousuario?.nombre_completo ?? null,
          encargadoId: fila.asignado_a_id,
          version: fila.version,
          cerradaEl: fila.cerrada_en && todayLocal(fila.cerrada_en),
        })),
        total,
        pagina,
        tamano,
        truncado: tamano === TAMANO_TODOS && total > TOPE_TODOS,
      };
    });
  }

  /** Who can be chosen in the filters: the ones that attend or have created some solicitud. */
  opciones(actor: SessionUser, scope: SolicitudScope['where'] = {}): Promise<BandejaOpciones> {
    const consulta = (where: object) => ({
      where,
      select: { id: true, nombre_completo: true } as const,
      orderBy: { nombre_completo: 'asc' } as const,
    });
    const aOpcion = (u: { id: number; nombre_completo: string }) => ({
      id: u.id,
      nombre: u.nombre_completo,
    });
    return this.transaction.run(contextOf(actor), async (tx) => ({
      encargados: (
        await tx.usuario.findMany(
          consulta({ solicitud_solicitud_asignado_a_idTousuario: { some: scope } }),
        )
      ).map(aOpcion),
      programadores: (
        await tx.usuario.findMany(
          consulta({ solicitud_solicitud_creado_por_idTousuario: { some: scope } }),
        )
      ).map(aOpcion),
    }));
  }

  /** The ids that match the name of the proyecto and the dates, without accents nor capitals; null without them. */
  private async porTexto(
    tx: Tx,
    { buscar, proyecto, desde, hasta }: BandejaConsulta,
    archivo: boolean,
  ): Promise<number[] | null> {
    if (!buscar && !proyecto && !desde && !hasta) return null;
    const filas = await tx.$queryRaw<{ id: number }[]>`
      SELECT s."id" FROM solicitud s
        LEFT JOIN proyecto p ON p."id" = s."proyecto_id"
        JOIN usuario u ON u."id" = s."creado_por_id"
       WHERE (${buscar ?? null}::text IS NULL
              OR EXISTS (
                SELECT 1 FROM unnest(ARRAY[
                         s."folio", coalesce(p."nombre", s."proyecto_nuevo_nombre"), u."nombre_completo"
                       ]::text[]) AS campo
                 WHERE strpos(normalizar_texto(campo), normalizar_texto(${buscar ?? null}::text)) > 0))
         AND (${proyecto ?? null}::text IS NULL
              OR strpos(normalizar_texto(coalesce(p."nombre", s."proyecto_nuevo_nombre", '')),
                        normalizar_texto(${proyecto ?? null}::text)) > 0)
         AND (${desde ?? null}::date IS NULL
              OR ((CASE WHEN ${archivo}::boolean THEN s."cerrada_en" ELSE s."creado_en" END)
                  AT TIME ZONE 'America/Mazatlan')::date >= ${desde ?? null}::date)
         AND (${hasta ?? null}::date IS NULL
              OR ((CASE WHEN ${archivo}::boolean THEN s."cerrada_en" ELSE s."creado_en" END)
                  AT TIME ZONE 'America/Mazatlan')::date <= ${hasta ?? null}::date)`;
    return filas.map((fila) => fila.id);
  }
}
