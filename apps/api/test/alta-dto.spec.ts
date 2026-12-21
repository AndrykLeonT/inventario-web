// The body of the alta of a red or a VLAN (HU-07): what the API accepts, what it leaves out and what it refuses with a
// message for each field. Nothing reaches the database from here.
import { NotFoundException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { FieldsException } from '../src/errors/fields.exception.js';
import { parseAltaDto, parseAltaEntidad } from '../src/inventario/alta/alta.dto.js';

const red = (extra: Record<string, unknown> = {}) => ({
  nombre: '  Red núcleo  ',
  forti: { id: 3 },
  activo: true,
  ...extra,
});
const vlan = (extra: Record<string, unknown> = {}) => red({ redId: 7, ...extra });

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

describe('the kind of record', () => {
  it('red and VLAN have an alta', () => {
    expect(parseAltaEntidad('red')).toBe('red');
    expect(parseAltaEntidad('vlan')).toBe('vlan');
  });

  it.each(['ip', 'host_fisico', 'servidor_virtual', 'proyecto', 'RED', '', 'red%20'])(
    '«%s» has no alta yet: 404',
    (entidad) => {
      expect(() => parseAltaEntidad(entidad)).toThrow(NotFoundException);
    },
  );
});

describe('a valid red', () => {
  it('trims the texts and leaves out the optional ones that come empty', () => {
    expect(parseAltaDto('red', red({ descripcion: '  ', segmentoCidr: '', notas: null }))).toEqual({
      entidad: 'red',
      datos: { nombre: 'Red núcleo', forti: { id: 3 }, activo: true },
    });
  });

  it('keeps what is given', () => {
    const { datos } = parseAltaDto(
      'red',
      red({ descripcion: ' Principal ', segmentoCidr: '10.0.0.0/16', notas: 'Ojo', activo: false }),
    );
    expect(datos).toEqual({
      nombre: 'Red núcleo',
      forti: { id: 3 },
      descripcion: 'Principal',
      segmentoCidr: '10.0.0.0/16',
      notas: 'Ojo',
      activo: false,
    });
  });

  it('a forti that is typed goes by its name, trimmed', () => {
    const { datos } = parseAltaDto('red', red({ forti: { nombre: '  Forti nuevo ' } }));
    expect(datos.forti).toEqual({ nombre: 'Forti nuevo' });
  });
});

describe('a valid VLAN', () => {
  it('has its red and, if given, its gateway', () => {
    const alta = parseAltaDto('vlan', vlan({ puertaEnlace: '10.0.0.1' }));
    expect(alta).toEqual({
      entidad: 'vlan',
      datos: {
        nombre: 'Red núcleo',
        forti: { id: 3 },
        activo: true,
        redId: 7,
        puertaEnlace: '10.0.0.1',
      },
    });
  });

  it('a red does not carry the fields of a VLAN', () => {
    const { datos } = parseAltaDto('red', red({ redId: 7, puertaEnlace: '10.0.0.1' }));
    expect(datos).not.toHaveProperty('redId');
    expect(datos).not.toHaveProperty('puertaEnlace');
  });
});

describe('what is refused, field by field', () => {
  it.each([
    [{ nombre: '' }, 'nombre', 'Escribe el nombre.'],
    [{ nombre: '   ' }, 'nombre', 'Escribe el nombre.'],
    [{ nombre: undefined }, 'nombre', 'Escribe el nombre.'],
    [{ nombre: 5 }, 'nombre', 'Escribe el nombre.'],
    [{ nombre: 'x'.repeat(151) }, 'nombre', 'El nombre no puede pasar de 150 caracteres.'],
    [{ forti: undefined }, 'forti', 'Elige o escribe un forti.'],
    [{ forti: {} }, 'forti', 'Elige o escribe un forti.'],
    [{ forti: { id: 0 } }, 'forti', 'Elige un forti de la lista.'],
    [{ forti: { id: '3' } }, 'forti', 'Elige un forti de la lista.'],
    [{ forti: { id: 1.5 } }, 'forti', 'Elige un forti de la lista.'],
    [{ forti: { id: 2_147_483_648 } }, 'forti', 'Elige un forti de la lista.'],
    [{ forti: { nombre: '  ' } }, 'forti', 'Elige o escribe un forti.'],
    [{ forti: { nombre: 'x'.repeat(151) } }, 'forti', 'El forti no puede pasar de 150 caracteres.'],
    [
      { descripcion: 'x'.repeat(256) },
      'descripcion',
      'La descripción no puede pasar de 255 caracteres.',
    ],
    [{ descripcion: 7 }, 'descripcion', 'Escribe un texto.'],
    [
      { segmentoCidr: '10.0.0.0' },
      'segmentoCidr',
      'Escribe un segmento válido, por ejemplo 192.0.2.0/24.',
    ],
    [
      { segmentoCidr: '10.0.0.0/33' },
      'segmentoCidr',
      'Escribe un segmento válido, por ejemplo 192.0.2.0/24.',
    ],
    [
      { segmentoCidr: '256.0.0.0/8' },
      'segmentoCidr',
      'Escribe un segmento válido, por ejemplo 192.0.2.0/24.',
    ],
    [{ notas: 'x'.repeat(4001) }, 'notas', 'Las notas no pueden pasar de 4000 caracteres.'],
    [{ activo: undefined }, 'activo', 'Indica si está activa.'],
    [{ activo: 'si' }, 'activo', 'Indica si está activa.'],
  ])('%j → %s', (extra, campo, mensaje) => {
    expect(fields(() => parseAltaDto('red', red(extra)))[campo]).toBe(mensaje);
  });

  it('says every wrong field at once, not the first one', () => {
    const problemas = fields(() =>
      parseAltaDto('red', { nombre: '', forti: null, segmentoCidr: 'x', activo: 'no' }),
    );
    expect(Object.keys(problemas).sort()).toEqual(['activo', 'forti', 'nombre', 'segmentoCidr']);
  });

  it.each([null, undefined, 'texto', 42, [], [{ nombre: 'x' }]])(
    'a body that is %j is refused',
    (body) => {
      expect(Object.keys(fields(() => parseAltaDto('red', body))).sort()).toEqual([
        'activo',
        'forti',
        'nombre',
      ]);
    },
  );

  it.each([
    [{ redId: undefined }, 'redId'],
    [{ redId: 0 }, 'redId'],
    [{ redId: '7' }, 'redId'],
    [{ redId: 2_147_483_648 }, 'redId'],
  ])('a VLAN without a valid red: %j', (extra, campo) => {
    expect(fields(() => parseAltaDto('vlan', vlan(extra)))[campo]).toBe(
      'Elige una red de la lista.',
    );
  });

  it.each(['10.0.0', '10.0.0.256', '10.0.0.1/24', 'a.b.c.d'])(
    'a gateway of «%s» is not an address',
    (puertaEnlace) => {
      const problemas = fields(() => parseAltaDto('vlan', vlan({ puertaEnlace })));
      expect(problemas['puertaEnlace']).toBe(
        'Escribe una dirección válida, por ejemplo 192.0.2.1.',
      );
    },
  );
});
