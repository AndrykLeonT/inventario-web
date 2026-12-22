import { Injectable, NotFoundException } from '@nestjs/common';
import {
  TAMANO_HISTORIAL,
  type AccionHistorial,
  type CambioHistorial,
  type CampoCambiado,
  type EntidadListado,
  type HistorialRespuesta,
} from '@inventario/shared';
import { contextOf } from '../../auth/current-user.js';
import type { SessionUser } from '../../auth/session.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import { TransactionService, type Tx } from '../../prisma/transaction.service.js';
import { NOT_FOUND } from '../detalle/detalle.dto.js';
import {
  CAMPOS_ENLAZADOS,
  FILTRO_HISTORIAL,
  TABLA_HISTORIAL,
  TABLAS_DEL_HISTORIAL,
} from './historial.registry.js';

interface Fila {
  cambio_id: string;
  accion: AccionHistorial;
  campo: string | null;
  valor_anterior: string | null;
  valor_nuevo: string | null;
  nota: string | null;
  fecha: Date;
  usuario: string | null;
}

const ID = /^\d{1,10}$/;

/**
 * The rows of a record: the ones of its own tables and, for a base de datos, the ones of its respaldos (HU-49, D-131),
 * which are records of their own (`respaldo_base_datos`) but are saved together with it, with its `cambio_id`.
 */
const filasDelRegistro = (
  entidad: EntidadListado,
  tablas: string[],
  id: number,
  h: Prisma.Sql,
): Prisma.Sql => {
  const propias = Prisma.sql`(${h}"tabla" = ANY(${tablas}::text[]) AND ${h}"registro_id" = ${id}::int)`;
  if (entidad !== 'base_datos') return propias;
  return Prisma.sql`(${propias} OR (${h}"tabla" = 'respaldo_base_datos' AND ${h}"registro_id" IN (
      SELECT "id" FROM respaldo_base_datos WHERE "base_datos_id" = ${id}::int)))`;
};

/** A respaldo, as a field of the base de datos: «Respaldo «Diario» · Ruta», with its value before and after. */
const NOMBRE_RESPALDO = Prisma.sql`coalesce(r."nombre", 'sin nombre #' || h."registro_id")`;
const ETIQUETA_RESPALDO = Prisma.sql`'Respaldo «' || ${NOMBRE_RESPALDO} || '»'`;

// The history of a record of the inventory (HU-19): the rows that the triggers wrote in `historial_cambios` (D-84),
// grouped by save, the newest first, in pages. It runs in the transaction of `TransactionService` with the role of the
// person, so the programador is refused by the database itself (only the DBA and the administrador can read the table,
// D-97); the controller already asks for the same two roles. It only reads: the table is append-only.
@Injectable()
export class HistorialService {
  constructor(private readonly transaction: TransactionService) {}

  async get(
    actor: SessionUser,
    entidad: EntidadListado,
    id: number,
    pagina: number,
  ): Promise<HistorialRespuesta> {
    const tabla = TABLA_HISTORIAL[entidad];
    const tipo = FILTRO_HISTORIAL[entidad];
    const tablas = [...TABLAS_DEL_HISTORIAL[entidad]];

    return this.transaction.run(contextOf(actor), async (tx) => {
      const existe = await tx.$queryRaw<unknown[]>(
        Prisma.sql`SELECT 1 FROM ${tabla} WHERE "id" = ${id}::int ${tipo ? Prisma.sql`AND ${tipo}` : Prisma.empty}`,
      );
      if (existe.length === 0) throw new NotFoundException(NOT_FOUND);

      const [{ total }] = await tx.$queryRaw<{ total: number }[]>(Prisma.sql`
        SELECT count(DISTINCT "cambio_id")::int AS total
          FROM historial_cambios
         WHERE ${filasDelRegistro(entidad, tablas, id, Prisma.empty)}`);

      const guardados = await tx.$queryRaw<{ cambio_id: string }[]>(Prisma.sql`
        SELECT "cambio_id"::text AS cambio_id
          FROM historial_cambios
         WHERE ${filasDelRegistro(entidad, tablas, id, Prisma.empty)}
         GROUP BY "cambio_id"
         ORDER BY min("fecha") DESC, min("id") DESC
         LIMIT ${TAMANO_HISTORIAL}::int OFFSET ${(pagina - 1) * TAMANO_HISTORIAL}::int`);
      const hayMas = pagina * TAMANO_HISTORIAL < total;
      if (guardados.length === 0) return { cambios: [], pagina, total, hayMas };

      const filas = await tx.$queryRaw<Fila[]>(Prisma.sql`
        SELECT h."cambio_id"::text AS cambio_id,
               -- A respaldo is a field of its base de datos: whatever was done to it, the save is an edit of the base
               CASE WHEN h."tabla" = 'respaldo_base_datos' THEN 'editar' ELSE h."accion"::text END AS accion,
               CASE WHEN h."tabla" <> 'respaldo_base_datos' THEN h."campo"
                    WHEN h."campo" IS NULL THEN ${ETIQUETA_RESPALDO}
                    ELSE ${ETIQUETA_RESPALDO} || ' · ' || CASE h."campo"
                      WHEN 'nombre' THEN 'Nombre' WHEN 'ubicacion' THEN 'Ubicación' WHEN 'ruta' THEN 'Ruta'
                      WHEN 'frecuencia' THEN 'Frecuencia' WHEN 'notas' THEN 'Notas' ELSE h."campo" END
               END AS campo,
               CASE WHEN h."tabla" = 'respaldo_base_datos' AND h."campo" IS NULL THEN
                      CASE h."accion"::text WHEN 'eliminar' THEN 'Vigente' WHEN 'restaurar' THEN 'Eliminado' END
                    ELSE h."valor_anterior" END AS valor_anterior,
               CASE WHEN h."tabla" = 'respaldo_base_datos' AND h."campo" IS NULL THEN
                      CASE h."accion"::text WHEN 'crear' THEN 'Agregado' WHEN 'eliminar' THEN 'Eliminado'
                                            WHEN 'restaurar' THEN 'Vigente' END
                    ELSE h."valor_nuevo" END AS valor_nuevo,
               h."nota" AS nota, h."fecha" AS fecha, u."nombre_completo" AS usuario
          FROM historial_cambios h
          LEFT JOIN usuario u ON u."id" = h."usuario_id"
          LEFT JOIN respaldo_base_datos r ON h."tabla" = 'respaldo_base_datos' AND r."id" = h."registro_id"
         WHERE ${filasDelRegistro(entidad, tablas, id, Prisma.sql`h.`)}
           -- The respaldos that a base is created with are part of its creation, not changes to list
           AND NOT (h."tabla" = 'respaldo_base_datos' AND h."accion"::text = 'crear' AND EXISTS (
                 SELECT 1 FROM historial_cambios c
                  WHERE c."cambio_id" = h."cambio_id" AND c."tabla" = 'servicio' AND c."accion"::text = 'crear'))
           AND h."cambio_id" = ANY(${guardados.map((g) => g.cambio_id)}::uuid[])
         ORDER BY h."id"`);

      const nombres = await this.resolver(tx, entidad, filas);
      return { cambios: agrupar(guardados, filas, nombres), pagina, total, hayMas };
    });
  }

  /** `campo` → (id → name) for the fields that point to another record, with one query per field. */
  private async resolver(
    tx: Tx,
    entidad: EntidadListado,
    filas: Fila[],
  ): Promise<Map<string, Map<string, string>>> {
    const resueltos = new Map<string, Map<string, string>>();
    for (const [campo, nombrar] of Object.entries(CAMPOS_ENLAZADOS[entidad])) {
      const ids = new Set<number>();
      for (const fila of filas) {
        if (fila.campo !== campo) continue;
        for (const valor of [fila.valor_anterior, fila.valor_nuevo]) {
          if (valor !== null && ID.test(valor)) ids.add(Number(valor));
        }
      }
      if (ids.size === 0) continue;
      const encontrados = await tx.$queryRaw<{ id: number; texto: string }[]>(nombrar([...ids]));
      resueltos.set(campo, new Map(encontrados.map((r) => [String(r.id), r.texto])));
    }
    return resueltos;
  }
}

/**
 * The saves in the order of the page. The action of a save is the one of its header row (the row with no field:
 * creation, elimination, restoration, import); one with only fields has the action of those fields.
 */
function agrupar(
  guardados: { cambio_id: string }[],
  filas: Fila[],
  nombres: Map<string, Map<string, string>>,
): CambioHistorial[] {
  const porGuardado = new Map<string, Fila[]>();
  for (const fila of filas) {
    const lista = porGuardado.get(fila.cambio_id);
    if (lista) lista.push(fila);
    else porGuardado.set(fila.cambio_id, [fila]);
  }

  const decir = (campo: string, valor: string | null): string | null =>
    valor === null
      ? null
      : (nombres.get(campo)?.get(valor) ??
        (ID.test(valor) && nombres.has(campo) ? `#${valor}` : valor));

  return guardados.flatMap(({ cambio_id }) => {
    const grupo = porGuardado.get(cambio_id);
    const primera = grupo?.[0];
    if (!grupo || !primera) return [];
    const encabezado = grupo.find((f) => f.campo === null) ?? primera;
    const campos: CampoCambiado[] = grupo
      .filter((f): f is Fila & { campo: string } => f.campo !== null)
      .map((f) => ({
        campo: f.campo,
        anterior: decir(f.campo, f.valor_anterior),
        nuevo: decir(f.campo, f.valor_nuevo),
      }));
    return [
      {
        cambioId: cambio_id,
        accion: encabezado.accion,
        fecha: primera.fecha.toISOString(),
        usuario: primera.usuario,
        nota: encabezado.nota,
        campos,
      },
    ];
  });
}
