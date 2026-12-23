import { Injectable } from '@nestjs/common';
import type { BarraIndicador, Indicadores } from '@inventario/shared';
import { contextOf } from '../../auth/current-user.js';
import type { SessionUser } from '../../auth/session.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import { TransactionService } from '../../prisma/transaction.service.js';
import { faltaAlguno } from '../campos-pendientes.js';

// «En contenedores» is recognized by how the name starts: the value of the catalog is «Contenedores (Docker/K8s)».
// The aliases are the ones that `campos-pendientes.ts` expects: `t` servicio, `e` aplicacion, `d` despliegue.
const APLICACIONES = Prisma.sql`servicio t
  JOIN aplicacion e ON e."servicio_id" = t."id" AND t."tipo" = 'aplicacion'
  LEFT JOIN despliegue d ON d."id" = e."despliegue_id"`;

// The indicators of the inventory (HU-37, D-154): only aplicaciones, active or not, never the eliminated ones.
@Injectable()
export class IndicadoresService {
  constructor(private readonly transaction: TransactionService) {}

  async obtener(actor: SessionUser): Promise<Indicadores> {
    return this.transaction.run(contextOf(actor), async (tx) => {
      const [totales] = await tx.$queryRaw<
        Pick<Indicadores, 'totalAplicaciones' | 'enContenedores' | 'incompletas'>[]
      >`
        SELECT count(*)::int AS "totalAplicaciones",
               count(*) FILTER (WHERE normalizar_texto(d."nombre") LIKE 'contenedores%')::int AS "enContenedores",
               count(*) FILTER (WHERE ${faltaAlguno('aplicacion')})::int AS incompletas
          FROM ${APLICACIONES}
         WHERE t."eliminado_en" IS NULL`;
      const porDespliegue = await tx.$queryRaw<BarraIndicador[]>(
        barras(Prisma.sql`despliegue`, Prisma.sql`e."despliegue_id"`),
      );
      const porCriticidad = await tx.$queryRaw<BarraIndicador[]>(
        barras(Prisma.sql`criticidad`, Prisma.sql`t."criticidad_id"`),
      );
      return { ...totales!, porDespliegue, porCriticidad };
    });
  }
}

// One bar for each value of the catalog that is active or in use, in the order of the catalog, and at the end the
// aplicaciones without a value, only when there is one.
const barras = (catalogo: Prisma.Sql, columna: Prisma.Sql) => Prisma.sql`
  WITH conteo AS (
    SELECT ${columna} AS id, count(*)::int AS total
      FROM ${APLICACIONES}
     WHERE t."eliminado_en" IS NULL
     GROUP BY 1
  )
  SELECT x.id, x.nombre, x.total
    FROM (
      SELECT c."id" AS id, c."nombre" AS nombre, COALESCE(n.total, 0) AS total
        FROM ${catalogo} c
        LEFT JOIN conteo n ON n.id = c."id"
       WHERE c."activo" OR n.total IS NOT NULL
      UNION ALL
      SELECT NULL, 'Sin especificar', n.total FROM conteo n WHERE n.id IS NULL
    ) x
   ORDER BY x.id NULLS LAST`;
