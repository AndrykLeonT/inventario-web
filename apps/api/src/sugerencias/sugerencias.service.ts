import { ForbiddenException, Injectable } from '@nestjs/common';
import {
  entidadDisponiblePara,
  MENSAJE_SUGERENCIAS_SIN_ACCESO,
  normalizarTexto,
  PARECIDO_MAXIMO,
  PARECIDO_MINIMO,
  type Parecido,
  type Rol,
  type Sugerencia,
} from '@inventario/shared';
import type { TransactionContext } from '../prisma/transaction-context.js';
import { TransactionService } from '../prisma/transaction.service.js';
import {
  consultaParecido,
  consultaSugerencias,
  FUENTES,
  toSugerencia,
  type EntidadConTabla,
} from './fuentes.js';
import type { SugerenciasQuery } from './sugerencias.dto.js';

/** Fields that have suggestions (the whitelist is also in the database function, db/02). */
export const CAMPOS_SUGERENCIA = ['lenguaje_framework', 'motor'] as const;
export type CampoSugerencia = (typeof CAMPOS_SUGERENCIA)[number];

const LIMITE_MAXIMO = 50;

interface Fila {
  id: number;
  valor: string;
  activo: boolean | null;
  exacto?: boolean;
}

const esCampoDeTexto = (entidad: string): entidad is CampoSugerencia =>
  (CAMPOS_SUGERENCIA as readonly string[]).includes(entidad);

// Suggestions for the datalists of the forms (HT-07, D-41). The records come from their own tables, read with the
// database role of the person: the programador can read only what db/03 gives it, so a mistake here still ends in a
// "permission denied" and not in a leak. The free texts (language, engine) come from sugerencias_texto()
// (SECURITY DEFINER): the programador cannot read the tables they come from. Everything compares ignoring case,
// spaces and accents with the same functions of the database as the unique indexes (D-91).
@Injectable()
export class SugerenciasService {
  constructor(private readonly database: TransactionService) {}

  /** Values that contain what was typed (the ones that start with it first), up to `limite`. */
  async sugerir(
    context: TransactionContext,
    rol: Rol,
    query: SugerenciasQuery,
  ): Promise<Sugerencia[]> {
    this.exigirAcceso(rol, query.entidad);
    if (esCampoDeTexto(query.entidad)) {
      const valores = await this.buscar(context, query.entidad, query.texto, LIMITE_MAXIMO);
      const typed = normalizarTexto(query.texto);
      return valores
        .map((valor) => ({ valor, empieza: normalizarTexto(valor).startsWith(typed) }))
        .sort((a, b) => Number(b.empieza) - Number(a.empieza))
        .slice(0, query.limite)
        .map(({ valor }) => ({ id: null, valor }));
    }
    const fuente = FUENTES[query.entidad as EntidadConTabla];
    const rows = await this.database.run(context, (tx) =>
      tx.$queryRaw<Fila[]>(
        consultaSugerencias(
          fuente,
          query.texto,
          query.limite,
          query.dependenciaId,
          rol !== 'programador',
        ),
      ),
    );
    return rows.map((row) => toSugerencia(row, fuente));
  }

  /**
   * Whether what was typed already exists: the record that is the same once normalized (`exacto`) and up to
   * PARECIDO_MAXIMO others that contain it or are contained in it (`similares`).
   */
  async parecido(
    context: TransactionContext,
    rol: Rol,
    query: SugerenciasQuery,
  ): Promise<Parecido> {
    this.exigirAcceso(rol, query.entidad);
    if (esCampoDeTexto(query.entidad)) {
      // The function returns the values that contain what was typed; the free texts are not records.
      const typed = normalizarTexto(query.texto);
      if (typed.length === 0) return { exacto: null, similares: [] };
      const valores = await this.buscar(context, query.entidad, query.texto, LIMITE_MAXIMO);
      const exacto = valores.find((valor) => normalizarTexto(valor) === typed);
      const similares =
        typed.length >= PARECIDO_MINIMO ? valores.filter((valor) => valor !== exacto) : [];
      return {
        exacto: exacto === undefined ? null : { id: null, valor: exacto },
        similares: similares.slice(0, PARECIDO_MAXIMO).map((valor) => ({ id: null, valor })),
      };
    }
    const fuente = FUENTES[query.entidad as EntidadConTabla];
    // A source that is a choice (the IP that a host can take) is not a name that is created: nothing is similar to it
    if (fuente.condicion) return { exacto: null, similares: [] };
    const rows = await this.database.run(context, (tx) =>
      tx.$queryRaw<Fila[]>(
        consultaParecido(fuente, query.texto, query.dependenciaId, rol !== 'programador'),
      ),
    );
    const exacta = rows.find((row) => row.exacto === true);
    return {
      exacto: exacta ? toSugerencia(exacta, fuente) : null,
      similares: rows
        .filter((row) => row !== exacta)
        .slice(0, PARECIDO_MAXIMO)
        .map((row) => toSugerencia(row, fuente)),
    };
  }

  /** Free-text suggestions through sugerencias_texto(): the only way for the programador to read them. */
  async buscar(
    context: TransactionContext,
    campo: CampoSugerencia,
    busqueda: string,
    limite = 10,
  ): Promise<string[]> {
    if (!CAMPOS_SUGERENCIA.includes(campo)) throw new Error(`Unknown suggestion field: ${campo}`);
    if (typeof busqueda !== 'string') throw new Error('busqueda must be text.');
    if (!Number.isInteger(limite) || limite < 1)
      throw new Error('limite must be a positive integer.');
    const rows = await this.database.run(
      context,
      (tx) =>
        tx.$queryRaw<{ valor: string }[]>`
          SELECT s AS valor
            FROM sugerencias_texto(${campo}::text, ${busqueda}::text, ${Math.min(limite, LIMITE_MAXIMO)}::integer) AS s`,
    );
    return rows.map((row) => row.valor);
  }

  private exigirAcceso(rol: Rol, entidad: SugerenciasQuery['entidad']): void {
    if (!entidadDisponiblePara(rol, entidad)) {
      throw new ForbiddenException(MENSAJE_SUGERENCIAS_SIN_ACCESO);
    }
  }
}
