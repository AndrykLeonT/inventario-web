// The fecha de vencimiento of what has one (HU-46) and what is about to expire (HT-10), D-150.
import { addDays, addMonths, minVencimientoCalendario, todayLocal } from './fechas.js';

export type ColorVencimiento = 'verde_pastel' | 'verde_claro' | 'amarillo' | 'rojo';

/** The last day that is shown in «Servicios por vencer»: two months from today. */
export const limiteDePorVencer = (now: Date = new Date()): string => addMonths(todayLocal(now), 2);

/** The color of a day (D-60); null when it is more than two months away. Expired ones are red. */
export function colorDeVencimiento(fecha: string, now: Date = new Date()): ColorVencimiento | null {
  const hoy = todayLocal(now);
  if (fecha <= addDays(hoy, 3)) return 'rojo';
  if (fecha <= addDays(hoy, 14)) return 'amarillo';
  if (fecha <= addMonths(hoy, 1)) return 'verde_claro';
  return fecha <= limiteDePorVencer(now) ? 'verde_pastel' : null;
}

/**
 * What the form says of the date that was chosen: the calendar blocks the first month (D-92). One that did not change
 * is kept, even expired. Empty is «Indefinido».
 */
export function validarVencimiento(fecha: string, anterior: string, now: Date = new Date()) {
  if (fecha === '' || fecha === anterior) return undefined;
  const minima = minVencimientoCalendario(now);
  if (fecha >= minima) return undefined;
  return `Elige una fecha a partir del ${minima.split('-').reverse().join('/')}.`;
}

export interface PorVencer {
  entidad: 'proyecto' | 'aplicacion' | 'api' | 'base_datos' | 'servidor_virtual' | 'ip' | 'vlan';
  id: number;
  nombre: string;
  /** `YYYY-MM-DD`. */
  fecha: string;
  color: ColorVencimiento;
  solicitudCancelada: boolean;
  /** The proyecto of a servicio, or the ones of the servicios of a virtual server; null when there is none. */
  proyecto: string | null;
  /** The programador of the solicitud it was created for; null when it was not created for one. */
  solicito: string | null;
}

/** «Vence hoy», «Vence en 9 días», «Venció hace 2 días». */
export function plazoDeVencimiento(fecha: string, now: Date = new Date()): string {
  const dias = Math.round((Date.parse(fecha) - Date.parse(todayLocal(now))) / 86_400_000);
  if (dias === 0) return 'Vence hoy';
  const cuantos = `${Math.abs(dias)} ${Math.abs(dias) === 1 ? 'día' : 'días'}`;
  return dias > 0 ? `Vence en ${cuantos}` : `Venció hace ${cuantos}`;
}
