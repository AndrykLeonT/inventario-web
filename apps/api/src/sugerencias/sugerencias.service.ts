import { Injectable } from '@nestjs/common';
import type { TransactionContext } from '../prisma/transaction-context.js';
import { TransactionService } from '../prisma/transaction.service.js';

/** Fields that have suggestions (the whitelist is also in the database function, db/02). */
export const CAMPOS_SUGERENCIA = ['lenguaje_framework', 'motor'] as const;
export type CampoSugerencia = (typeof CAMPOS_SUGERENCIA)[number];

const LIMITE_MAXIMO = 50;

// Suggestions for the datalists of the forms (HT-27; the endpoint comes with HT-07).
// The programador cannot read the tables the values come from; sugerencias_texto() (SECURITY DEFINER)
// returns them, ignoring case, spaces and accents, and without the values of deleted services.
@Injectable()
export class SugerenciasService {
  constructor(private readonly database: TransactionService) {}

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
}
