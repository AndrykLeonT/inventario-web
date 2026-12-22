import { Injectable } from '@nestjs/common';
import { colorDeVencimiento, limiteDePorVencer, type PorVencer } from '@inventario/shared';
import { contextOf } from '../../auth/current-user.js';
import type { SessionUser } from '../../auth/session.service.js';
import { TransactionService } from '../../prisma/transaction.service.js';

type Fila = Omit<PorVencer, 'color'>;

// What expires in two months or less, and what already did (HT-10, D-150): proyectos, servicios, virtual servers, IP and
// VLANs, active or not, never the eliminated ones; the nearest first. «Solicitud cancelada» when it was created for one.
@Injectable()
export class PorVencerService {
  constructor(private readonly transaction: TransactionService) {}

  async list(actor: SessionUser, now: Date = new Date()): Promise<PorVencer[]> {
    const limite = limiteDePorVencer(now);
    const filas = await this.transaction.run(
      contextOf(actor),
      (tx) =>
        tx.$queryRaw<Fila[]>`
        SELECT x.entidad, x.id, x.nombre, to_char(x.fecha, 'YYYY-MM-DD') AS fecha, x."solicitudCancelada",
               x.proyecto, x.solicito
          FROM (
            SELECT 'proyecto' AS entidad, p."id" AS id, p."nombre" AS nombre, p."fecha_vencimiento" AS fecha,
                   COALESCE(s."estado" = 'cancelado', false) AS "solicitudCancelada",
                   NULL::text AS proyecto, u."nombre_completo" AS solicito
              FROM proyecto p
              LEFT JOIN solicitud s ON s."id" = p."solicitud_origen_id"
              LEFT JOIN usuario u ON u."id" = s."creado_por_id"
             WHERE p."eliminado_en" IS NULL
            UNION ALL
            SELECT v."tipo"::text, v."id", v."nombre", v."fecha_vencimiento",
                   COALESCE(o.cancelada, false), p."nombre", o.solicito
              FROM servicio v
              JOIN proyecto p ON p."id" = v."proyecto_id"
              LEFT JOIN LATERAL (
                SELECT s."estado" = 'cancelado' AS cancelada, u."nombre_completo" AS solicito
                  FROM elemento_solicitado e
                  JOIN solicitud s ON s."id" = e."solicitud_id"
                  JOIN usuario u ON u."id" = s."creado_por_id"
                 WHERE e."servicio_id" = v."id"
                 LIMIT 1
              ) o ON true
             WHERE v."eliminado_en" IS NULL
            UNION ALL
            SELECT 'servidor_virtual', m."id", m."nombre", m."fecha_vencimiento", false,
                   (SELECT string_agg(DISTINCT p."nombre", ', ')
                      FROM servicio v JOIN proyecto p ON p."id" = v."proyecto_id"
                     WHERE v."servidor_virtual_id" = m."id" AND v."eliminado_en" IS NULL),
                   NULL
              FROM servidor_virtual m WHERE m."eliminado_en" IS NULL
            UNION ALL
            SELECT 'ip', i."id", i."direccion", i."fecha_vencimiento", false, NULL, NULL
              FROM ip i WHERE i."eliminado_en" IS NULL
            UNION ALL
            SELECT 'vlan', l."id", l."nombre", l."fecha_vencimiento", false, NULL, NULL
              FROM vlan l WHERE l."eliminado_en" IS NULL
          ) x
         WHERE x.fecha <= ${limite}::date
         ORDER BY x.fecha, x.nombre, x.id`,
    );
    return filas.map((fila) => ({ ...fila, color: colorDeVencimiento(fila.fecha, now)! }));
  }
}
