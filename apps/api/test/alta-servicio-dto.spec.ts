// The body of the alta of an aplicacion and of an API (HU-12): what the API accepts, what it leaves out and what it
// refuses with a message for each field. Nothing reaches the database from here.
import { describe, expect, it } from 'vitest';
import { FieldsException } from '../src/errors/fields.exception.js';
import { parseAltaDto, parseAltaEntidad } from '../src/inventario/alta/alta.dto.js';

const aplicacion = (extra: Record<string, unknown> = {}) => ({
  nombre: '  Portal de becas  ',
  proyectoId: 3,
  activo: true,
  ...extra,
});
const api = aplicacion;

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
  it('aplicacion and api have an alta', () => {
    expect(parseAltaEntidad('aplicacion')).toBe('aplicacion');
    expect(parseAltaEntidad('api')).toBe('api');
  });
});

describe('a valid aplicacion', () => {
  it('trims the texts and leaves out the optional ones that come empty', () => {
    expect(
      parseAltaDto(
        'aplicacion',
        aplicacion({
          criticidad: null,
          despliegue: undefined,
          lenguajeFramework: '  ',
          repositorio: '',
          propietario: null,
          servidorVirtualId: null,
          esPropia: null,
          notas: '',
        }),
      ),
    ).toEqual({
      entidad: 'aplicacion',
      datos: { nombre: 'Portal de becas', proyectoId: 3, activo: true },
    });
  });

  it('keeps everything that was sent, a new catalog value as a name and «es propia» as a boolean', () => {
    expect(
      parseAltaDto(
        'aplicacion',
        aplicacion({
          servidorVirtualId: 9,
          criticidad: { nombre: ' Alta ' },
          despliegue: { id: 2 },
          tipoComponente: { id: 4 },
          arquitectura: { nombre: 'Monolito' },
          lenguajeFramework: ' Node.js ',
          versionLenguaje: ' 20.1 ',
          repositorio: ' grupo/repo ',
          esPropia: false,
          propietario: ' Ana ',
          hostFqdn: ' app.ejemplo.test ',
          activo: false,
          notas: ' Revisar ',
        }),
      ),
    ).toEqual({
      entidad: 'aplicacion',
      datos: {
        nombre: 'Portal de becas',
        proyectoId: 3,
        servidorVirtualId: 9,
        criticidad: { nombre: 'Alta' },
        despliegue: { id: 2 },
        tipoComponente: { id: 4 },
        arquitectura: { nombre: 'Monolito' },
        lenguajeFramework: 'Node.js',
        versionLenguaje: '20.1',
        repositorio: 'grupo/repo',
        esPropia: false,
        propietario: 'Ana',
        hostFqdn: 'app.ejemplo.test',
        activo: false,
        notas: 'Revisar',
      },
    });
  });

  it('accepts the longest texts that are allowed', () => {
    expect(() =>
      parseAltaDto(
        'aplicacion',
        aplicacion({
          nombre: 'n'.repeat(150),
          lenguajeFramework: 'l'.repeat(100),
          versionLenguaje: 'v'.repeat(30),
          repositorio: 'r'.repeat(200),
          propietario: 'p'.repeat(150),
          hostFqdn: 'h'.repeat(255),
          notas: 'x'.repeat(4000),
        }),
      ),
    ).not.toThrow();
  });
});

describe('a valid API', () => {
  it('keeps what an API has, and leaves out what only an aplicacion has', () => {
    expect(
      parseAltaDto(
        'api',
        api({
          estilo: { nombre: 'REST' },
          versionApi: ' v2 ',
          criticidad: { id: 1 },
          tipoComponente: { id: 4 },
          hostFqdn: 'app.ejemplo.test',
          esPropia: true,
        }),
      ),
    ).toEqual({
      entidad: 'api',
      datos: {
        nombre: 'Portal de becas',
        proyectoId: 3,
        activo: true,
        estilo: { nombre: 'REST' },
        versionApi: 'v2',
        criticidad: { id: 1 },
      },
    });
  });
});

describe('what is not valid says what is wrong, field by field', () => {
  it.each([
    [{ nombre: '' }, 'nombre'],
    [{ nombre: 'n'.repeat(151) }, 'nombre'],
    [{ proyectoId: undefined }, 'proyectoId'],
    [{ proyectoId: 0 }, 'proyectoId'],
    [{ proyectoId: '3' }, 'proyectoId'],
    [{ servidorVirtualId: 'a' }, 'servidorVirtualId'],
    [{ servidorVirtualId: -2 }, 'servidorVirtualId'],
  ])('%j → «%s»', (extra, campo) => {
    expect(Object.keys(fields(() => parseAltaDto('aplicacion', aplicacion(extra))))).toEqual([
      campo,
    ]);
    expect(Object.keys(fields(() => parseAltaDto('api', api(extra))))).toEqual([campo]);
  });

  it.each([
    [{ criticidad: { id: 0 } }, 'criticidad', 'Elige una criticidad de la lista.'],
    [{ criticidad: { nombre: '  ' } }, 'criticidad', 'Escribe la criticidad o déjalo en blanco.'],
    [{ despliegue: 'x' }, 'despliegue', 'Elige o escribe el despliegue.'],
    [{ tipoComponente: { id: 'a' } }, 'tipoComponente', 'Elige un tipo de componente de la lista.'],
    [{ arquitectura: { id: -1 } }, 'arquitectura', 'Elige una arquitectura de la lista.'],
    [
      { lenguajeFramework: 'l'.repeat(101) },
      'lenguajeFramework',
      'El lenguaje o framework no puede pasar de 100 caracteres.',
    ],
    [
      { versionLenguaje: 'v'.repeat(31) },
      'versionLenguaje',
      'La versión del lenguaje no puede pasar de 30 caracteres.',
    ],
    [
      { repositorio: 'r'.repeat(201) },
      'repositorio',
      'El repositorio no puede pasar de 200 caracteres.',
    ],
    [
      { propietario: 'p'.repeat(151) },
      'propietario',
      'El propietario no puede pasar de 150 caracteres.',
    ],
    [{ hostFqdn: 'h'.repeat(256) }, 'hostFqdn', 'El host o FQDN no puede pasar de 255 caracteres.'],
    [{ esPropia: 'si' }, 'esPropia', 'Indica Sí o No.'],
    [{ lenguajeFramework: 7 }, 'lenguajeFramework', 'Escribe un texto.'],
    [{ notas: 'x'.repeat(4001) }, 'notas', 'Las notas no pueden pasar de 4000 caracteres.'],
    [{ activo: undefined }, 'activo', 'Indica si está activa.'],
    [{ activo: 'si' }, 'activo', 'Indica si está activa.'],
  ])('an aplicacion with %j → %s', (extra, campo, mensaje) => {
    expect(fields(() => parseAltaDto('aplicacion', aplicacion(extra)))[campo]).toBe(mensaje);
  });

  it.each([
    [{ estilo: { id: 0 } }, 'estilo', 'Elige un estilo de la lista.'],
    [{ estilo: { nombre: ' ' } }, 'estilo', 'Escribe el estilo de la API o déjalo en blanco.'],
    [
      { versionApi: 'v'.repeat(31) },
      'versionApi',
      'La versión de la API no puede pasar de 30 caracteres.',
    ],
    [{ criticidad: { id: 0 } }, 'criticidad', 'Elige una criticidad de la lista.'],
    [{ activo: null }, 'activo', 'Indica si está activa.'],
  ])('an API with %j → %s', (extra, campo, mensaje) => {
    expect(fields(() => parseAltaDto('api', api(extra)))[campo]).toBe(mensaje);
  });

  it.each([null, undefined, 'texto', 42, []])('a body that is %j is refused', (body) => {
    for (const tipo of ['aplicacion', 'api'] as const) {
      expect(Object.keys(fields(() => parseAltaDto(tipo, body))).sort()).toEqual([
        'activo',
        'nombre',
        'proyectoId',
      ]);
    }
  });
});

describe('the relations of the alta (HU-14)', () => {
  it('«consume» and «consulta» are lists of ids; the same id twice is one, and empty or missing is none', () => {
    expect(
      parseAltaDto('aplicacion', aplicacion({ consume: [4, 5, 4], consulta: [9] })),
    ).toMatchObject({ datos: { consume: [4, 5], consulta: [9] } });
    const sin = parseAltaDto('api', api({ consume: [], consulta: null })) as unknown as {
      datos: Record<string, unknown>;
    };
    expect('consume' in sin.datos).toBe(false);
    expect('consulta' in sin.datos).toBe(false);
  });

  it.each([5, 'uno', {}, [1, 'a'], [0], [-1], [1.5], [null], [2_147_483_648]])(
    '%j is not a list of ids: it is refused under its field',
    (valor) => {
      expect(fields(() => parseAltaDto('aplicacion', aplicacion({ consume: valor })))).toEqual({
        consume: 'Elige las aplicaciones y APIs de la lista.',
      });
      expect(fields(() => parseAltaDto('api', api({ consulta: valor })))).toEqual({
        consulta: 'Elige las bases de datos de la lista.',
      });
    },
  );

  it('fifty is the most of each list', () => {
    const ids = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
    expect(() => parseAltaDto('aplicacion', aplicacion({ consume: ids(50) }))).not.toThrow();
    expect(fields(() => parseAltaDto('api', api({ consulta: ids(51) })))).toEqual({
      consulta: 'Se pueden elegir hasta 50 servicios.',
    });
  });

  it('a base de datos does not take them: they are left out', () => {
    const { datos } = parseAltaDto('base_datos', {
      nombre: 'BD',
      proyectoId: 3,
      activo: true,
      consume: [1],
      consulta: [2],
    }) as unknown as { datos: Record<string, unknown> };
    expect('consume' in datos || 'consulta' in datos).toBe(false);
  });
});
