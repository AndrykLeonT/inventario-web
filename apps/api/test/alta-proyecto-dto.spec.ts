// The body of the alta of a proyecto (HU-11): what the API accepts, what it leaves out and what it refuses with a
// message for each field. Nothing reaches the database from here.
import { describe, expect, it } from 'vitest';
import { FieldsException } from '../src/errors/fields.exception.js';
import { parseAltaDto } from '../src/inventario/alta/alta.dto.js';

const proyecto = (extra: Record<string, unknown> = {}) => ({
  nombre: '  Portal de trámites  ',
  dependencia: { id: 3 },
  activo: true,
  ...extra,
});

function fields(fn: () => unknown): Record<string, string> {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(FieldsException);
    expect((error as FieldsException).getStatus()).toBe(400);
    return (error as FieldsException).fields;
  }
  throw new Error('It was valid, and it should not have been.');
}

describe('a valid proyecto', () => {
  it('trims the texts and leaves out the optional ones that come empty', () => {
    expect(
      parseAltaDto('proyecto', proyecto({ descripcion: '  ', area: null, notas: '' })),
    ).toEqual({
      entidad: 'proyecto',
      datos: { nombre: 'Portal de trámites', dependencia: { id: 3 }, activo: true },
    });
  });

  it('keeps everything that was sent, with a new dependencia and area as names', () => {
    expect(
      parseAltaDto(
        'proyecto',
        proyecto({
          descripcion: ' Trámites en línea ',
          dependencia: { nombre: ' Secretaría nueva ' },
          area: { nombre: ' Dirección nueva ' },
          activo: false,
          notas: ' Revisar ',
        }),
      ),
    ).toEqual({
      entidad: 'proyecto',
      datos: {
        nombre: 'Portal de trámites',
        descripcion: 'Trámites en línea',
        dependencia: { nombre: 'Secretaría nueva' },
        area: { nombre: 'Dirección nueva' },
        activo: false,
        notas: 'Revisar',
      },
    });
  });

  it('an area that is chosen goes as its id', () => {
    expect(parseAltaDto('proyecto', proyecto({ area: { id: 9 } }))).toMatchObject({
      datos: { area: { id: 9 } },
    });
  });

  it('accepts the longest name, description and notes that are allowed', () => {
    expect(() =>
      parseAltaDto(
        'proyecto',
        proyecto({
          nombre: 'n'.repeat(150),
          descripcion: 'd'.repeat(4000),
          notas: 'x'.repeat(4000),
        }),
      ),
    ).not.toThrow();
  });
});

describe('a proyecto that is not valid says what is wrong, field by field', () => {
  it.each([
    [{ nombre: '' }, 'nombre'],
    [{ nombre: '   ' }, 'nombre'],
    [{ nombre: 'n'.repeat(151) }, 'nombre'],
    [{ nombre: 7 }, 'nombre'],
  ])('%j → «%s»', (extra, campo) => {
    expect(Object.keys(fields(() => parseAltaDto('proyecto', proyecto(extra))))).toEqual([campo]);
  });

  it.each([
    [{ dependencia: undefined }, 'dependencia', 'Elige o escribe la dependencia.'],
    [{ dependencia: null }, 'dependencia', 'Elige o escribe la dependencia.'],
    [{ dependencia: 'x' }, 'dependencia', 'Elige o escribe la dependencia.'],
    [{ dependencia: { nombre: '  ' } }, 'dependencia', 'Elige o escribe la dependencia.'],
    [{ dependencia: { id: 0 } }, 'dependencia', 'Elige una dependencia de la lista.'],
    [{ dependencia: { id: 'a' } }, 'dependencia', 'Elige una dependencia de la lista.'],
    [{ area: { id: -1 } }, 'area', 'Elige un área de la lista.'],
    [
      { descripcion: 'd'.repeat(4001) },
      'descripcion',
      'La descripción no puede pasar de 4000 caracteres.',
    ],
    [{ notas: 'x'.repeat(4001) }, 'notas', 'Las notas no pueden pasar de 4000 caracteres.'],
    [{ activo: undefined }, 'activo', 'Indica si está activo.'],
    [{ activo: 'si' }, 'activo', 'Indica si está activo.'],
  ])('%j → %s', (extra, campo, mensaje) => {
    expect(fields(() => parseAltaDto('proyecto', proyecto(extra)))[campo]).toBe(mensaje);
  });

  it.each([null, undefined, 'texto', 42, []])('a body that is %j is refused', (body) => {
    expect(Object.keys(fields(() => parseAltaDto('proyecto', body))).sort()).toEqual([
      'activo',
      'dependencia',
      'nombre',
    ]);
  });
});
