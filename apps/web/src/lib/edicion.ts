// Editing a record of the inventory in the browser (HU-49, D-131): the two calls to the API and how the forms read
// what they start with. The forms are the ones of the alta; given `inicial`, they are editing.
import type {
  AltaRespuesta,
  RespaldoEdicion,
  EdicionRespuesta,
  EntidadEdicion,
  Sugerencia,
  ValoresEdicion,
} from '@inventario/shared';
import { api, type ApiClient } from '#lib/api/client.ts';

export type { EdicionRespuesta, ValoresEdicion } from '@inventario/shared';

export const pedirEdicion = (entidad: EntidadEdicion, id: number, client: ApiClient = api) =>
  client.get<EdicionRespuesta>(`/inventario/${entidad}/${id}/edicion`);

/** Saves the edit: the same data as the alta and the moment that the form was given (`actualizadoEn`). */
export const guardarEdicion = (
  entidad: EntidadEdicion,
  id: number,
  datos: object,
  actualizadoEn: string,
  client: ApiClient = api,
) => client.put<AltaRespuesta>(`/inventario/${entidad}/${id}`, { ...datos, actualizadoEn });

/** The text that a field starts with: the value of the record, or empty (in the alta, there is no record). */
export function textoInicial(inicial: ValoresEdicion | undefined, campo: string): string {
  const valor = inicial?.[campo];
  return typeof valor === 'string' || typeof valor === 'number' ? String(valor) : '';
}

/** What a list field starts with: the value that was chosen (with its name), or nothing. */
export function elegidoInicial(
  inicial: ValoresEdicion | undefined,
  campo: string,
): Sugerencia | null {
  const valor = inicial?.[campo];
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor) ? valor : null;
}

/** What a field of several values starts with (the relations of a servicio): the ones that it has, or none. */
export function listaInicial(inicial: ValoresEdicion | undefined, campo: string): Sugerencia[] {
  const valor = inicial?.[campo];
  return Array.isArray(valor) ? ([...valor] as Sugerencia[]) : [];
}

/** The respaldos that a base de datos starts with, with their number: that is how the API knows which one each row is. */
export function respaldosIniciales(
  inicial: ValoresEdicion | undefined,
  campo = 'respaldos',
): RespaldoEdicion[] {
  const valor = inicial?.[campo];
  return Array.isArray(valor) ? ([...valor] as RespaldoEdicion[]) : [];
}

/** A yes/no field that starts with the value of the record, or with `predeterminado` in the alta. */
export function sinoInicial(
  inicial: ValoresEdicion | undefined,
  campo: string,
  predeterminado: boolean,
): boolean {
  const valor = inicial?.[campo];
  return typeof valor === 'boolean' ? valor : predeterminado;
}
