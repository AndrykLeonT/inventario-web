import { Injectable } from '@nestjs/common';
import {
  LISTADO_OPCIONES,
  TAMANO_INICIAL,
  TAMANO_TODOS,
  TOPE_TODOS,
  type EntidadListado,
  type ListadoConsulta,
  type ListadoFila,
  type ListadoRespuesta,
} from '@inventario/shared';
import { contextOf } from '../auth/current-user.js';
import type { SessionUser } from '../auth/session.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { TransactionService } from '../prisma/transaction.service.js';
import { faltaAlguno, pendientesDe } from '../inventario/campos-pendientes.js';
import { DEFINICIONES } from './listado.registry.js';

// The listing of the inventory (HU-16.1, D-64). The permissions are the ones of the role of the person: the query runs
// in the transaction of `TransactionService`, which takes their role of PostgreSQL, so what the database does not let
// them read does not come out (D-97). The controller already asks for DBA or administrador.
@Injectable()
export class ListadoService {
  constructor(private readonly transaction: TransactionService) {}

  async list(
    actor: SessionUser,
    entidad: EntidadListado,
    consulta: ListadoConsulta = {},
    /** Exporting (HU-35): every row that matches, up to this many, whatever the page. */
    limite?: number,
  ): Promise<ListadoRespuesta> {
    const definicion = DEFINICIONES[entidad];
    const opciones = LISTADO_OPCIONES[entidad];

    const conditions: Prisma.Sql[] = [];
    const eliminados = consulta.eliminados ?? 'ocultar';
    if (eliminados === 'ocultar') conditions.push(Prisma.sql`t."eliminado_en" IS NULL`);
    if (eliminados === 'solo') conditions.push(Prisma.sql`t."eliminado_en" IS NOT NULL`);
    if (consulta.estado !== undefined) {
      conditions.push(Prisma.sql`t."estado" = ${consulta.estado}::estado_registro`);
    }
    if (consulta.buscar !== undefined) {
      conditions.push(
        Prisma.sql`strpos(normalizar_texto(concat_ws(' ', ${Prisma.join(definicion.buscar, ', ')})), normalizar_texto(${consulta.buscar}::text)) > 0`,
      );
    }
    if (consulta.pendientes) conditions.push(faltaAlguno(entidad));
    if (consulta.disponibilidad !== undefined) {
      // the DTO only lets it through for the listings that have it
      const condition = definicion.disponibilidad?.[consulta.disponibilidad];
      if (condition !== undefined) conditions.push(condition);
    }
    for (const [key, id] of Object.entries(consulta.filtros ?? {})) {
      const column = definicion.filtros[key];
      if (column === undefined) continue; // the DTO only lets through the filters of the entity
      conditions.push(Prisma.sql`${column} = ${id}::int`);
    }
    const where =
      conditions.length > 0 ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}` : Prisma.empty;

    // The ones that are not in the list never reach the query: it is the first column when none is asked.
    const key = consulta.orden ?? opciones.orden[0];
    const expression = definicion.orden[key] ?? definicion.orden[opciones.orden[0]]!;
    const direction = consulta.dir === 'desc' ? Prisma.sql`DESC` : Prisma.sql`ASC`;

    const tamano = consulta.tamano ?? TAMANO_INICIAL;
    const todos = tamano === TAMANO_TODOS;
    const limit = limite ?? (todos ? TOPE_TODOS : tamano);
    const pagina = todos || limite !== undefined ? 1 : (consulta.pagina ?? 1);
    const offset = (pagina - 1) * limit;

    return this.transaction.run(contextOf(actor), async (tx) => {
      const [{ total }] = await tx.$queryRaw<{ total: number }[]>(
        Prisma.sql`SELECT count(*)::int AS total FROM ${definicion.from} ${where}`,
      );
      const filas = await tx.$queryRaw<ListadoFila[]>(Prisma.sql`
        SELECT t."id" AS id, t."estado"::text AS estado, (t."eliminado_en" IS NOT NULL) AS eliminado,
               ${pendientesDe(entidad)} AS pendientes,
               ${definicion.columnas}
          FROM ${definicion.from}
          ${where}
         ORDER BY ${expression} ${direction} NULLS LAST, t."id"
         LIMIT ${limit}::int OFFSET ${offset}::int`);
      return { filas, total, pagina, tamano, truncado: todos && total > TOPE_TODOS };
    });
  }
}
