// Suggestions of the datalists and the warning of "ya existe uno parecido" from the browser (HU-06, HT-07, D-41).
// Every call throws `ApiError`; the field that uses them never lets a failure get in the way of typing.
import {
  SUGERENCIA_LIMITE,
  type EntidadSugerencia,
  type Parecido,
  type Sugerencia,
} from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';

export interface SugerenciasOpciones {
  /** The areas are searched inside one dependencia. */
  dependenciaId?: number;
  limite?: number;
}

function query(
  entidad: EntidadSugerencia,
  texto: string,
  dependenciaId: number | undefined,
  limite?: number,
): string {
  const params = new URLSearchParams({ entidad });
  if (texto.trim() !== '') params.set('q', texto.trim());
  if (limite !== undefined)
    params.set('limite', String(Math.min(limite, SUGERENCIA_LIMITE.maximo)));
  if (dependenciaId !== undefined) params.set('dependencia_id', String(dependenciaId));
  return params.toString();
}

/** The values that contain what was typed (with nothing typed, the first ones). */
export function pedirSugerencias(
  entidad: EntidadSugerencia,
  texto: string,
  { dependenciaId, limite }: SugerenciasOpciones = {},
  client: ApiClient = api,
) {
  return client.get<Sugerencia[]>(`/sugerencias?${query(entidad, texto, dependenciaId, limite)}`);
}

/** The record that is the same once normalized, and the similar ones. */
export function pedirParecido(
  entidad: EntidadSugerencia,
  texto: string,
  dependenciaId?: number,
  client: ApiClient = api,
) {
  return client.get<Parecido>(`/sugerencias/parecido?${query(entidad, texto, dependenciaId)}`);
}
