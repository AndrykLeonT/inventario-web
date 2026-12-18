import {
  BUSQUEDA_MAX,
  ENTIDAD_CON_DEPENDENCIA,
  SUGERENCIA_LIMITE,
  esEntidadSugerencia,
  type EntidadSugerencia,
} from '@inventario/shared';
import { InputException } from '../errors/input.exception.js';

export interface SugerenciasQuery {
  entidad: EntidadSugerencia;
  /** What was typed, trimmed. Empty is allowed (the menu when the field gets the focus). */
  texto: string;
  limite: number;
  dependenciaId?: number;
}

const CONTROL_CHARACTERS = /\p{Cc}/u;
const ID = /^[1-9][0-9]{0,9}$/;
const LIMIT = /^[0-9]{1,3}$/;

const asText = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

// The query string of GET /sugerencias and /sugerencias/parecido. Nothing here reaches the database unchecked:
// the entity is one of a closed list, the text is bounded and free of control characters, the numbers are integers.
export function parseSugerenciasQuery(query: unknown): SugerenciasQuery {
  const raw = (typeof query === 'object' && query !== null ? query : {}) as Record<string, unknown>;

  const entidad = asText(raw.entidad);
  if (!esEntidadSugerencia(entidad)) throw new InputException('La lista que buscas no existe.');

  const texto = (raw.q === undefined ? '' : asText(raw.q))?.trim();
  if (texto === undefined || CONTROL_CHARACTERS.test(texto)) {
    throw new InputException('Lo que escribiste no es válido.');
  }
  if (texto.length > BUSQUEDA_MAX) {
    throw new InputException(`Escribe menos de ${BUSQUEDA_MAX} caracteres para buscar.`);
  }

  let limite: number = SUGERENCIA_LIMITE.porOmision;
  if (raw.limite !== undefined) {
    const given = asText(raw.limite);
    if (given === undefined || !LIMIT.test(given) || Number(given) < 1) {
      throw new InputException('El límite de resultados no es válido.');
    }
    limite = Math.min(Number(given), SUGERENCIA_LIMITE.maximo);
  }

  let dependenciaId: number | undefined;
  if (raw.dependencia_id !== undefined) {
    const given = asText(raw.dependencia_id);
    if (given === undefined || !ID.test(given))
      throw new InputException('La dependencia no es válida.');
    dependenciaId = Number(given);
  }
  if (entidad === ENTIDAD_CON_DEPENDENCIA && dependenciaId === undefined) {
    throw new InputException('Elige primero la dependencia.');
  }

  return { entidad, texto, limite, ...(dependenciaId === undefined ? {} : { dependenciaId }) };
}
