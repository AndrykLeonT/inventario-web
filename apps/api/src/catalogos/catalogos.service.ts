import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import {
  CATALOGO_ETIQUETA,
  CATALOGO_GRUPOS,
  CATALOGOS,
  CATALOGO_CON_DEPENDENCIA,
  type Catalogo,
  type CatalogoResumen,
  type CatalogoValor,
} from '@inventario/shared';
import { contextOf } from '../auth/current-user.js';
import type { SessionUser } from '../auth/session.service.js';
import { FieldsException } from '../errors/fields.exception.js';
import { Prisma } from '../generated/prisma/client.js';
import {
  RegistroConflictError,
  RegistroNotFoundError,
  readDatabaseError,
} from '../prisma/database-error.js';
import { TransactionService, type Tx } from '../prisma/transaction.service.js';
import { identifier } from '../sugerencias/fuentes.js';
import type { CreateValorDto, ValoresFilter } from './catalogos.dto.js';
import {
  consultaTotales,
  consultaValores,
  DEFINICIONES,
  indiceUnico,
} from './catalogos.registry.js';

const NOT_FOUND = 'No se encontró ese valor.';

interface Row {
  id: number;
  nombre: string;
  activo: boolean;
  en_uso: number;
  dependencia_id: number | null;
  dependencia_nombre: string | null;
  areas: number | null;
  areas_activas: number | null;
}

const view = (row: Row): CatalogoValor => ({
  id: row.id,
  nombre: row.nombre,
  activo: row.activo,
  enUso: row.en_uso,
  eliminable: row.en_uso === 0,
  ...(row.dependencia_id === null
    ? {}
    : { dependenciaId: row.dependencia_id, dependenciaNombre: row.dependencia_nombre ?? '' }),
  ...(row.areas === null ? {} : { areas: row.areas, areasActivas: row.areas_activas ?? 0 }),
});

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Why a value in use cannot be deleted, in the words of the dialog. */
function inUseMessage(catalogo: Catalogo, row: Row): string {
  const advice = 'Desactívalo para que ya no se sugiera en registros nuevos.';
  if (catalogo === 'dependencia' && (row.areas ?? 0) > 0) {
    return `No se puede eliminar: la dependencia tiene ${plural(row.areas!, 'área', 'áreas')}. ${advice}`;
  }
  const who = row.en_uso === 1 ? 'lo usa 1 registro' : `lo usan ${row.en_uso} registros`;
  return `No se puede eliminar: ${who}. ${advice}`;
}

const REPEATED: Record<Catalogo, string> = Object.fromEntries(
  CATALOGOS.map((catalogo) => [
    catalogo,
    catalogo === 'area'
      ? 'Ya existe un área con ese nombre en esa dependencia.'
      : 'Ya existe un valor con ese nombre.',
  ]),
) as Record<Catalogo, string>;

/** A repeated name is the one error of saving that has its own message; any other comes back unchanged. */
function translateSave(catalogo: Catalogo, error: unknown): unknown {
  const { code, constraint } = readDatabaseError(error);
  if (code === '23505' && constraint === indiceUnico(catalogo)) {
    return new RegistroConflictError('nombre_duplicado', REPEATED[catalogo], constraint, {
      cause: error,
    });
  }
  return error;
}

// Mantener catálogos (HT-11, D-71, D-89, D-90). The 13 catalogs behave the same: add, rename, deactivate, activate and,
// when no record uses the value, delete it for real. Only the department reaches it (the controller and the database
// both say so, D-97), and every write goes in a transaction signed by the person, so the history of the database
// records it (create, edit and delete with the previous value). The warning of "a similar one exists" is not here:
// the screen asks for it apart with GET /sugerencias/parecido (HT-07), before it saves.
@Injectable()
export class CatalogosService {
  constructor(private readonly transaction: TransactionService) {}

  /** The side selector: each catalog with its group and how many values it has. */
  async resumen(actor: SessionUser): Promise<CatalogoResumen[]> {
    const rows = await this.transaction.run(contextOf(actor), (tx) =>
      tx.$queryRaw<{ catalogo: Catalogo; total: number }[]>(consultaTotales()),
    );
    const totals = new Map(rows.map((row) => [row.catalogo, row.total]));
    return CATALOGO_GRUPOS.flatMap((grupo) =>
      grupo.catalogos.map((catalogo) => ({
        catalogo,
        etiqueta: CATALOGO_ETIQUETA[catalogo],
        grupo: grupo.etiqueta,
        total: totals.get(catalogo) ?? 0,
      })),
    );
  }

  /** The values, searched without regard to case, spaces or accents (D-91), with the filters of state and dependencia. */
  async list(
    actor: SessionUser,
    catalogo: Catalogo,
    { buscar, estado, dependenciaId }: ValoresFilter,
  ): Promise<CatalogoValor[]> {
    const conditions: Prisma.Sql[] = [];
    if (buscar !== undefined) {
      conditions.push(
        Prisma.sql`strpos(normalizar_texto(t."nombre"), normalizar_texto(${buscar}::text)) > 0`,
      );
    }
    if (estado !== undefined) conditions.push(Prisma.sql`t."activo" = ${estado === 'activo'}`);
    if (dependenciaId !== undefined) {
      conditions.push(Prisma.sql`t."dependencia_id" = ${dependenciaId}`);
    }
    const rows = await this.transaction.run(contextOf(actor), (tx) =>
      tx.$queryRaw<Row[]>(consultaValores(catalogo, { conditions })),
    );
    return rows.map(view);
  }

  /** Adds a value. An area is added to an active dependencia. */
  async create(
    actor: SessionUser,
    catalogo: Catalogo,
    dto: CreateValorDto,
  ): Promise<CatalogoValor> {
    const table = identifier(DEFINICIONES[catalogo].tabla);
    try {
      return await this.transaction.run(contextOf(actor), async (tx) => {
        let inserted: { id: number }[];
        if (catalogo === CATALOGO_CON_DEPENDENCIA) {
          await this.requireActiveDependencia(tx, dto.dependenciaId!);
          inserted = await tx.$queryRaw<{ id: number }[]>(
            Prisma.sql`INSERT INTO ${table} ("nombre", "dependencia_id") VALUES (${dto.nombre}, ${dto.dependenciaId!}) RETURNING "id"`,
          );
        } else {
          inserted = await tx.$queryRaw<{ id: number }[]>(
            Prisma.sql`INSERT INTO ${table} ("nombre") VALUES (${dto.nombre}) RETURNING "id"`,
          );
        }
        return view(await this.load(tx, catalogo, inserted[0]!.id));
      });
    } catch (error) {
      throw translateSave(catalogo, error);
    }
  }

  /** Renames a value: the records that use it show the new name because they keep its id. */
  async rename(
    actor: SessionUser,
    catalogo: Catalogo,
    id: number,
    nombre: string,
  ): Promise<CatalogoValor> {
    const table = identifier(DEFINICIONES[catalogo].tabla);
    try {
      return await this.transaction.run(contextOf(actor), async (tx) => {
        const updated = await tx.$queryRaw<{ id: number }[]>(
          Prisma.sql`UPDATE ${table} SET "nombre" = ${nombre} WHERE "id" = ${id} RETURNING "id"`,
        );
        if (updated.length === 0) throw new RegistroNotFoundError(NOT_FOUND);
        return view(await this.load(tx, catalogo, id));
      });
    } catch (error) {
      throw translateSave(catalogo, error);
    }
  }

  /**
   * Activates or deactivates a value. Deactivating a dependencia deactivates its areas (a trigger of the database,
   * D-82); activating it does not bring them back. An area is not activated while its dependencia is not.
   */
  async setEstado(
    actor: SessionUser,
    catalogo: Catalogo,
    id: number,
    activo: boolean,
  ): Promise<CatalogoValor> {
    const table = identifier(DEFINICIONES[catalogo].tabla);
    return this.transaction.run(contextOf(actor), async (tx) => {
      if (activo && catalogo === CATALOGO_CON_DEPENDENCIA) {
        // FOR SHARE: the dependencia cannot be deactivated by someone else before this one is saved.
        const [owner] = await tx.$queryRaw<{ activo: boolean }[]>(
          Prisma.sql`SELECT d."activo" FROM "area" a JOIN "dependencia" d ON d."id" = a."dependencia_id"
                      WHERE a."id" = ${id} FOR SHARE OF d`,
        );
        if (!owner) throw new RegistroNotFoundError(NOT_FOUND);
        if (!owner.activo) {
          throw new UnprocessableEntityException(
            'No se puede activar el área: su dependencia está desactivada. Activa primero la dependencia.',
          );
        }
      }
      const updated = await tx.$queryRaw<{ id: number }[]>(
        Prisma.sql`UPDATE ${table} SET "activo" = ${activo} WHERE "id" = ${id} RETURNING "id"`,
      );
      if (updated.length === 0) throw new RegistroNotFoundError(NOT_FOUND);
      return view(await this.load(tx, catalogo, id));
    });
  }

  /**
   * Deletes a value for real, only if no record uses it (D-90). The database repeats the rule with the foreign keys
   * (ON DELETE RESTRICT): if someone starts using it between the count and the delete, that one answers.
   */
  async remove(actor: SessionUser, catalogo: Catalogo, id: number): Promise<void> {
    const table = identifier(DEFINICIONES[catalogo].tabla);
    try {
      await this.transaction.run(contextOf(actor), async (tx) => {
        const row = await this.find(tx, catalogo, id);
        if (!row) throw new RegistroNotFoundError(NOT_FOUND);
        if (row.en_uso > 0) throw new RegistroConflictError('en_uso', inUseMessage(catalogo, row));
        const deleted = await tx.$executeRaw(Prisma.sql`DELETE FROM ${table} WHERE "id" = ${id}`);
        if (deleted === 0) throw new RegistroNotFoundError(NOT_FOUND);
      });
    } catch (error) {
      if (readDatabaseError(error).code === '23503') {
        throw new RegistroConflictError(
          'en_uso',
          'No se puede eliminar: otro registro empezó a usarlo. Desactívalo para que ya no se sugiera en registros nuevos.',
          undefined,
          { cause: error },
        );
      }
      throw error;
    }
  }

  private async find(tx: Tx, catalogo: Catalogo, id: number): Promise<Row | undefined> {
    const [row] = await tx.$queryRaw<Row[]>(
      consultaValores(catalogo, { conditions: [Prisma.sql`t."id" = ${id}`] }),
    );
    return row;
  }

  private async load(tx: Tx, catalogo: Catalogo, id: number): Promise<Row> {
    const row = await this.find(tx, catalogo, id);
    if (!row) throw new RegistroNotFoundError(NOT_FOUND);
    return row;
  }

  /** The dependencia of a new area exists and is active; it is locked so nobody deactivates it meanwhile. */
  private async requireActiveDependencia(tx: Tx, dependenciaId: number): Promise<void> {
    const [dependencia] = await tx.$queryRaw<{ activo: boolean }[]>(
      Prisma.sql`SELECT "activo" FROM "dependencia" WHERE "id" = ${dependenciaId} FOR SHARE`,
    );
    if (!dependencia) {
      throw new FieldsException(400, 'invalid_request', 'Hay datos que no son válidos.', {
        dependenciaId: 'Esa dependencia no existe.',
      });
    }
    if (!dependencia.activo) {
      throw new FieldsException(422, 'rule_violation', 'Esa dependencia está desactivada.', {
        dependenciaId: 'La dependencia está desactivada. Actívala para agregarle áreas.',
      });
    }
  }
}
