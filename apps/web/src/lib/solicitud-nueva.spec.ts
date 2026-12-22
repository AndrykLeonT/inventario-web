// The capture of "Nueva solicitud" (HU-20): what would be sent and whether something would be lost.
import { describe, expect, it } from 'vitest';
import { aDatosGenerales, capturaInicial, hayCaptura } from './solicitud-nueva.ts';

describe('aDatosGenerales', () => {
  it('sends the chosen ones by id, the written ones as text, and leaves out what is empty', () => {
    expect(
      aDatosGenerales({
        ...capturaInicial(' Ana '),
        numOficio: ' OF-1 ',
        dependenciaTexto: 'Secretaría',
        dependencia: { id: 4, valor: 'Secretaría' },
        proyectoTexto: ' Nuevo ',
      }),
    ).toEqual({
      numOficio: 'OF-1',
      dependencia: { id: 4 },
      responsable: 'Ana',
      proyecto: { texto: 'Nuevo' },
    });
  });
});

describe('hayCaptura', () => {
  it('is false as it starts and true when something was written', () => {
    expect(hayCaptura(capturaInicial('Ana'), 'Ana')).toBe(false);
    expect(hayCaptura({ ...capturaInicial('Ana'), comentarios: 'x' }, 'Ana')).toBe(true);
  });
});
