import { EXPORTACION_INVENTARIO } from '@inventario/shared';
import { describe, expect, it } from 'vitest';
import { SECCIONES_LISTADO } from './listado-columnas.ts';

// The file has the columns of the screen (HU-35): if one side changes, the other has to.
describe('the columns of the export', () => {
  it.each(Object.values(SECCIONES_LISTADO))('are the ones of $titulo', (seccion) => {
    expect(EXPORTACION_INVENTARIO[seccion.entidad].columnas).toEqual(
      seccion.columnas.map(({ clave, titulo }) => ({ clave, titulo })),
    );
  });
});
