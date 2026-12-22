// The tarjetas of "Nueva solicitud" (HU-21.2): what each type sends and the date that the calendar allows.
import { describe, expect, it } from 'vitest';
import { aTarjeta, erroresDeTarjeta, tarjetaNueva, tieneDatos } from './solicitud-tarjetas.ts';

const AHORA = new Date('2026-12-22T18:00:00Z');
const bd = () => ({ ...tarjetaNueva(1, 'base_datos'), nombre: 'BD' });

describe('aTarjeta', () => {
  it('sends only the fields of its type, without the empty ones', () => {
    expect(
      aTarjeta({
        ...tarjetaNueva(1, 'api'),
        nombre: ' API ',
        estiloId: '3',
        motor: 'no va',
        fecha: '2027-03-01',
      }),
    ).toEqual({ tipo: 'api', nombre: 'API', estiloId: 3 });
  });

  it('«al DBA» only goes while the motor or the version is missing', () => {
    expect(aTarjeta({ ...bd(), restoACargoDelDba: true })).toMatchObject({
      restoACargoDelDba: true,
    });
    expect(
      aTarjeta({ ...bd(), restoACargoDelDba: true, motor: 'PostgreSQL', version: '16' }),
    ).toEqual({ tipo: 'base_datos', nombre: 'BD', motor: 'PostgreSQL', version: '16' });
  });
});

describe('the date of a tarjeta', () => {
  const error = (fecha: string) =>
    erroresDeTarjeta({ ...bd(), conFecha: true, fecha }, AHORA)['fechaVencimiento'];

  it('blocks the first month and asks for a date when it is not indefinite', () => {
    expect(error('')).toBe('Elige una fecha o marca Indefinido.');
    expect(error('2027-01-21')).toBe('Elige una fecha a partir del 22/01/2027.');
    expect(error('2027-01-22')).toBeUndefined();
    expect(erroresDeTarjeta(bd(), AHORA)).toEqual({});
  });
});

it('an untouched card has nothing to lose', () => {
  expect(tieneDatos(tarjetaNueva(1, 'api'))).toBe(false);
  expect(tieneDatos(bd())).toBe(true);
});
