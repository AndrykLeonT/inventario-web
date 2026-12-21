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
  it('red, VLAN, IP, host, virtual server and proyecto have an alta', () => {
    expect(parseAltaEntidad('proyecto')).toBe('proyecto');
    expect(parseAltaEntidad('red')).toBe('red');
    expect(parseAltaEntidad('vlan')).toBe('vlan');
    expect(parseAltaEntidad('ip')).toBe('ip');
    expect(parseAltaEntidad('host_fisico')).toBe('host_fisico');
    expect(parseAltaEntidad('servidor_virtual')).toBe('servidor_virtual');
  });

  it.each(['servicio', 'RED', '', 'red%20'])('«%s» has no alta yet: 404', (entidad) => {
    expect(() => parseAltaEntidad(entidad)).toThrow(NotFoundException);
  });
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
    expect(datos).toMatchObject({ forti: { nombre: 'Forti nuevo' } });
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

const ip = (extra: Record<string, unknown> = {}) => ({
  direccion: ' 10.7.1.9 ',
  vlanId: 4,
  tipoAsignacion: { id: 2 },
  activo: true,
  ...extra,
});

describe('a valid IP', () => {
  it('trims the texts and leaves out the optional ones that come empty', () => {
    expect(parseAltaDto('ip', ip({ nombre: '  ', notas: '' }))).toEqual({
      entidad: 'ip',
      datos: { direccion: '10.7.1.9', vlanId: 4, tipoAsignacion: { id: 2 }, activo: true },
    });
  });

  it('keeps what is given, and a type that is typed goes by its name', () => {
    const { datos } = parseAltaDto(
      'ip',
      ip({
        nombre: ' Base de datos ',
        notas: 'Reservada',
        tipoAsignacion: { nombre: ' Cámara ' },
        activo: false,
      }),
    );
    expect(datos).toEqual({
      direccion: '10.7.1.9',
      vlanId: 4,
      nombre: 'Base de datos',
      tipoAsignacion: { nombre: 'Cámara' },
      notas: 'Reservada',
      activo: false,
    });
  });

  it('does not carry the fields of a red', () => {
    const { datos } = parseAltaDto('ip', ip({ forti: { id: 1 }, segmentoCidr: '10.0.0.0/8' }));
    expect(datos).not.toHaveProperty('forti');
    expect(datos).not.toHaveProperty('segmentoCidr');
  });
});

describe('what is refused in an IP, field by field', () => {
  it.each([
    [{ direccion: '' }, 'direccion', 'Escribe la dirección IP.'],
    [{ direccion: undefined }, 'direccion', 'Escribe la dirección IP.'],
    [{ direccion: 7 }, 'direccion', 'Escribe la dirección IP.'],
    [{ direccion: '10.0.0' }, 'direccion', 'Escribe una dirección válida, por ejemplo 192.0.2.1.'],
    [
      { direccion: '10.0.0.256' },
      'direccion',
      'Escribe una dirección válida, por ejemplo 192.0.2.1.',
    ],
    [
      { direccion: '10.0.0.1/24' },
      'direccion',
      'Escribe una dirección válida, por ejemplo 192.0.2.1.',
    ],
    [
      { direccion: '010.0.0.1' },
      'direccion',
      'Escribe una dirección válida, por ejemplo 192.0.2.1.',
    ],
    [{ direccion: 'a.b.c.d' }, 'direccion', 'Escribe una dirección válida, por ejemplo 192.0.2.1.'],
    [{ vlanId: undefined }, 'vlanId', 'Elige una VLAN de la lista.'],
    [{ vlanId: 0 }, 'vlanId', 'Elige una VLAN de la lista.'],
    [{ vlanId: '4' }, 'vlanId', 'Elige una VLAN de la lista.'],
    [{ tipoAsignacion: undefined }, 'tipoAsignacion', 'Elige o escribe un tipo de asignación.'],
    [{ tipoAsignacion: { id: 0 } }, 'tipoAsignacion', 'Elige un tipo de asignación de la lista.'],
    [
      { tipoAsignacion: { nombre: '  ' } },
      'tipoAsignacion',
      'Elige o escribe un tipo de asignación.',
    ],
    [{ nombre: 'x'.repeat(151) }, 'nombre', 'El nombre no puede pasar de 150 caracteres.'],
    [{ nombre: 9 }, 'nombre', 'Escribe un texto.'],
    [{ notas: 'x'.repeat(4001) }, 'notas', 'Las notas no pueden pasar de 4000 caracteres.'],
    [{ activo: undefined }, 'activo', 'Indica si está activa.'],
  ])('%j → %s', (extra, campo, mensaje) => {
    expect(fields(() => parseAltaDto('ip', ip(extra)))[campo]).toBe(mensaje);
  });

  it.each([null, undefined, 'texto', 42, []])('a body that is %j is refused', (body) => {
    expect(Object.keys(fields(() => parseAltaDto('ip', body))).sort()).toEqual([
      'activo',
      'direccion',
      'tipoAsignacion',
      'vlanId',
    ]);
  });
});

const host = (extra: Record<string, unknown> = {}) => ({
  nombre: ' host-01.ejemplo.test ',
  activo: true,
  ...extra,
});

describe('a valid host', () => {
  it('trims the texts and leaves out the optional ones that come empty', () => {
    expect(
      parseAltaDto('host_fisico', host({ descripcion: ' ', ubicacion: '', notas: '', ipId: null })),
    ).toEqual({
      entidad: 'host_fisico',
      datos: { nombre: 'host-01.ejemplo.test', activo: true },
    });
  });

  it('keeps what is given', () => {
    expect(
      parseAltaDto(
        'host_fisico',
        host({
          descripcion: ' Principal ',
          ubicacion: ' Sala 2, rack 4 ',
          ipId: 12,
          notas: 'Revisar',
          activo: false,
        }),
      ),
    ).toEqual({
      entidad: 'host_fisico',
      datos: {
        nombre: 'host-01.ejemplo.test',
        descripcion: 'Principal',
        ubicacion: 'Sala 2, rack 4',
        ipId: 12,
        notas: 'Revisar',
        activo: false,
      },
    });
  });

  it('accepts a name as long as the column, which is longer than the one of a red', () => {
    const { datos } = parseAltaDto('host_fisico', host({ nombre: 'x'.repeat(255) }));
    expect(datos.nombre).toHaveLength(255);
  });
});

describe('what is refused in a host, field by field', () => {
  it.each([
    [{ nombre: '' }, 'nombre', 'Escribe el nombre o el dominio.'],
    [{ nombre: undefined }, 'nombre', 'Escribe el nombre o el dominio.'],
    [{ nombre: 5 }, 'nombre', 'Escribe el nombre o el dominio.'],
    [{ nombre: 'x'.repeat(256) }, 'nombre', 'El nombre no puede pasar de 255 caracteres.'],
    [
      { descripcion: 'x'.repeat(256) },
      'descripcion',
      'La descripción no puede pasar de 255 caracteres.',
    ],
    [{ ubicacion: 'x'.repeat(151) }, 'ubicacion', 'La ubicación no puede pasar de 150 caracteres.'],
    [{ ubicacion: 3 }, 'ubicacion', 'Escribe un texto.'],
    [{ notas: 'x'.repeat(4001) }, 'notas', 'Las notas no pueden pasar de 4000 caracteres.'],
    [{ ipId: 0 }, 'ipId', 'Elige una IP de la lista.'],
    [{ ipId: '4' }, 'ipId', 'Elige una IP de la lista.'],
    [{ ipId: 1.5 }, 'ipId', 'Elige una IP de la lista.'],
    [{ ipId: 2_147_483_648 }, 'ipId', 'Elige una IP de la lista.'],
    [{ activo: undefined }, 'activo', 'Indica si está activo.'],
    [{ activo: 'si' }, 'activo', 'Indica si está activo.'],
  ])('%j → %s', (extra, campo, mensaje) => {
    expect(fields(() => parseAltaDto('host_fisico', host(extra)))[campo]).toBe(mensaje);
  });

  it.each([null, undefined, 'texto', 42, []])('a body that is %j is refused', (body) => {
    expect(Object.keys(fields(() => parseAltaDto('host_fisico', body))).sort()).toEqual([
      'activo',
      'nombre',
    ]);
  });
});

const servidor = (extra: Record<string, unknown> = {}) => ({
  nombre: ' vm-web-01 ',
  hostFisicoId: 3,
  activo: true,
  ...extra,
});

describe('a valid virtual server', () => {
  it('only needs the name and the host: the rest is left out and the flags are No', () => {
    expect(
      parseAltaDto('servidor_virtual', servidor({ cpu: null, notas: '', ipId: null })),
    ).toEqual({
      entidad: 'servidor_virtual',
      datos: {
        nombre: 'vm-web-01',
        hostFisicoId: 3,
        migrarNube: false,
        convertirContenedor: false,
        activo: true,
      },
    });
  });

  it('keeps everything that is given, and a catalog value that is typed goes by its name', () => {
    expect(
      parseAltaDto(
        'servidor_virtual',
        servidor({
          cpu: 8,
          memoriaGb: 16.5,
          numDiscos: 0,
          espacioDiscoGb: 500,
          sistemaOperativo: { id: 4 },
          versionDocker: { nombre: ' 24.0.1 ' },
          versionCompose: { id: 2 },
          ipId: 9,
          migrarNube: true,
          convertirContenedor: true,
          notas: ' Revisar ',
          activo: false,
        }),
      ),
    ).toEqual({
      entidad: 'servidor_virtual',
      datos: {
        nombre: 'vm-web-01',
        hostFisicoId: 3,
        cpu: 8,
        memoriaGb: 16.5,
        numDiscos: 0,
        espacioDiscoGb: 500,
        sistemaOperativo: { id: 4 },
        versionDocker: { nombre: '24.0.1' },
        versionCompose: { id: 2 },
        ipId: 9,
        migrarNube: true,
        convertirContenedor: true,
        notas: 'Revisar',
        activo: false,
      },
    });
  });
});

describe('what is refused in a virtual server, field by field', () => {
  it.each([
    [{ nombre: '' }, 'nombre', 'Escribe el nombre.'],
    [{ nombre: 'x'.repeat(151) }, 'nombre', 'El nombre no puede pasar de 150 caracteres.'],
    [{ hostFisicoId: undefined }, 'hostFisicoId', 'Elige un host físico de la lista.'],
    [{ hostFisicoId: 0 }, 'hostFisicoId', 'Elige un host físico de la lista.'],
    [{ hostFisicoId: '3' }, 'hostFisicoId', 'Elige un host físico de la lista.'],
    [{ ipId: 0 }, 'ipId', 'Elige una IP de la lista.'],
    [{ cpu: 0 }, 'cpu', 'La CPU debe ser mayor que 0.'],
    [{ cpu: 1.5 }, 'cpu', 'La CPU debe ser un número entero.'],
    [{ cpu: -2 }, 'cpu', 'La CPU debe ser mayor que 0.'],
    [{ cpu: '4' }, 'cpu', 'Escribe un número.'],
    [{ cpu: 2_147_483_648 }, 'cpu', 'La CPU es demasiado grande.'],
    [{ memoriaGb: 0 }, 'memoriaGb', 'La memoria debe ser mayor que 0.'],
    [{ memoriaGb: 16.555 }, 'memoriaGb', 'La memoria admite hasta dos decimales.'],
    [{ memoriaGb: 1_000_000 }, 'memoriaGb', 'La memoria es demasiado grande.'],
    [
      { memoriaGb: Number.NaN },
      'memoriaGb',
      'La memoria debe ser un número, por ejemplo 16 o 16.5.',
    ],
    [{ numDiscos: -1 }, 'numDiscos', 'El número de discos no puede ser negativo.'],
    [{ numDiscos: 2.5 }, 'numDiscos', 'El número de discos debe ser un número entero.'],
    [{ espacioDiscoGb: 0 }, 'espacioDiscoGb', 'El espacio debe ser mayor que 0.'],
    [{ espacioDiscoGb: 0.001 }, 'espacioDiscoGb', 'El espacio admite hasta dos decimales.'],
    [{ espacioDiscoGb: 100_000_000 }, 'espacioDiscoGb', 'El espacio es demasiado grande.'],
    [
      { sistemaOperativo: { id: 0 } },
      'sistemaOperativo',
      'Elige un sistema operativo de la lista.',
    ],
    [
      { sistemaOperativo: { nombre: ' ' } },
      'sistemaOperativo',
      'Escribe el sistema operativo o déjalo en blanco.',
    ],
    [{ versionDocker: { id: -1 } }, 'versionDocker', 'Elige una versión de Docker de la lista.'],
    [{ versionCompose: 'x' }, 'versionCompose', 'Elige o escribe la versión de Docker Compose.'],
    [{ migrarNube: 'no' }, 'migrarNube', 'Indica Sí o No.'],
    [{ convertirContenedor: 1 }, 'convertirContenedor', 'Indica Sí o No.'],
    [{ notas: 'x'.repeat(4001) }, 'notas', 'Las notas no pueden pasar de 4000 caracteres.'],
    [{ activo: undefined }, 'activo', 'Indica si está activo.'],
  ])('%j → %s', (extra, campo, mensaje) => {
    expect(fields(() => parseAltaDto('servidor_virtual', servidor(extra)))[campo]).toBe(mensaje);
  });

  it.each([null, undefined, 'texto', 42, []])('a body that is %j is refused', (body) => {
    expect(Object.keys(fields(() => parseAltaDto('servidor_virtual', body))).sort()).toEqual([
      'activo',
      'hostFisicoId',
      'nombre',
    ]);
  });
});
