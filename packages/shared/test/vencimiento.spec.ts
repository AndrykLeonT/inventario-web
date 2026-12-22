import { describe, expect, it } from 'vitest';
import { timeLocal } from '../src/fechas.js';
import {
  colorDeVencimiento,
  limiteDePorVencer,
  plazoDeVencimiento,
  validarVencimiento,
} from '../src/vencimiento.js';

// Noon of 2026-12-22 in Mazatlan
const HOY = new Date('2026-12-22T19:00:00Z');

describe('vencimiento', () => {
  it('gives each range its color (HT-10)', () => {
    const color = (fecha: string) => colorDeVencimiento(fecha, HOY);
    expect(color('2026-01-01')).toBe('rojo');
    expect(color('2026-12-25')).toBe('rojo');
    expect(color('2026-12-26')).toBe('amarillo');
    expect(color('2027-01-05')).toBe('amarillo');
    expect(color('2027-01-06')).toBe('verde_claro');
    expect(color('2027-01-22')).toBe('verde_claro');
    expect(color('2027-01-23')).toBe('verde_pastel');
    expect(color('2027-02-22')).toBe('verde_pastel');
    expect(color('2027-02-23')).toBeNull();
    expect(limiteDePorVencer(HOY)).toBe('2027-02-22');
  });

  it('says how long is left (HU-43)', () => {
    expect(plazoDeVencimiento('2026-12-22', HOY)).toBe('Vence hoy');
    expect(plazoDeVencimiento('2026-12-23', HOY)).toBe('Vence en 1 día');
    expect(plazoDeVencimiento('2027-01-01', HOY)).toBe('Vence en 10 días');
    expect(plazoDeVencimiento('2026-12-20', HOY)).toBe('Venció hace 2 días');
  });

  it('gives the time of Mazatlan', () => {
    expect(timeLocal(HOY)).toBe('12:00');
    expect(timeLocal(new Date('2026-12-22T07:05:00Z'))).toBe('00:05');
  });

  it('blocks the first month but keeps a date that did not change (HU-46)', () => {
    expect(validarVencimiento('', '', HOY)).toBeUndefined();
    expect(validarVencimiento('2027-01-21', '', HOY)).toContain('22/01/2027');
    expect(validarVencimiento('2027-01-22', '', HOY)).toBeUndefined();
    expect(validarVencimiento('2026-01-01', '2026-01-01', HOY)).toBeUndefined();
  });
});
