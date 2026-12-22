// The general data of a new solicitud (HU-20): what is required, the limits and the área of a written dependencia.
import { describe, expect, it } from 'vitest';
import {
  COMENTARIOS_MAX,
  validarDatosGenerales,
  type DatosGeneralesSolicitud,
} from '../src/solicitud-alta.js';
import { minVencimientoCalendario } from '../src/fechas.js';

const completa: DatosGeneralesSolicitud = {
  numOficio: 'OF-0412/2026',
  dependencia: { id: 1 },
  responsable: 'Ana Torres',
  proyecto: { texto: 'Gestor de convenios' },
};
const errores = (extra: Partial<DatosGeneralesSolicitud>) =>
  Object.keys(validarDatosGenerales({ ...completa, ...extra }));

describe('validarDatosGenerales', () => {
  it('accepts what is required, with the rest empty', () => {
    expect(validarDatosGenerales(completa)).toEqual({});
  });

  it('asks for the required ones', () => {
    expect(
      errores({
        numOficio: '  ',
        dependencia: { texto: '' },
        responsable: '',
        proyecto: { texto: ' ' },
      }),
    ).toEqual(['numOficio', 'dependencia', 'responsable', 'proyecto']);
  });

  it('keeps the limits of the database', () => {
    expect(errores({ numOficio: 'x'.repeat(51) })).toEqual(['numOficio']);
    expect(errores({ proyecto: { texto: 'x'.repeat(151) } })).toEqual(['proyecto']);
    expect(errores({ comentarios: 'x'.repeat(COMENTARIOS_MAX) })).toEqual([]);
    expect(errores({ comentarios: 'x'.repeat(COMENTARIOS_MAX + 1) })).toEqual(['comentarios']);
    expect(errores({ fechaOficio: '2026-02-30' })).toEqual(['fechaOficio']);
  });

  it('an existing área needs an existing dependencia; a written one does not', () => {
    expect(errores({ area: { id: 3 } })).toEqual([]);
    expect(errores({ dependencia: { texto: 'Otra' }, area: { id: 3 } })).toEqual(['area']);
    expect(errores({ dependencia: { texto: 'Otra' }, area: { texto: 'Sistemas' } })).toEqual([]);
  });
});

describe('minVencimientoCalendario', () => {
  const desde = (dia: string) => minVencimientoCalendario(new Date(`${dia}T18:00:00Z`));

  it('is one month after today, or the last day of a shorter month', () => {
    expect(desde('2026-12-22')).toBe('2027-01-22');
    expect(desde('2027-01-31')).toBe('2027-02-28');
    expect(desde('2026-03-31')).toBe('2026-04-30');
  });
});
