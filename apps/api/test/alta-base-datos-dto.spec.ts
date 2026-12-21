// The body of the alta of a base de datos (HU-13, D-127): what the API accepts, what it leaves out and what it refuses
// with a message for each field, the respaldos included (an error says its row). Nothing reaches the database from here.
import { describe, expect, it } from 'vitest';
import { FieldsException } from '../src/errors/fields.exception.js';
import { parseAltaDto, parseAltaEntidad } from '../src/inventario/alta/alta.dto.js';

const baseDatos = (extra: Record<string, unknown> = {}) => ({
  nombre: '  Base de becas  ',
  proyectoId: 3,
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

const parse = (body: unknown) => parseAltaDto('base_datos', body);
const conTexto = (campo: string, valor: unknown) =>
  fields(() => parse(baseDatos({ [campo]: valor })));

describe('the kind of record', () => {
  it('base_datos has an alta', () => {
    expect(parseAltaEntidad('base_datos')).toBe('base_datos');
  });
});

describe('a valid base de datos', () => {
  it('trims the texts, leaves out the optional ones that come empty, and has no respaldos by default', () => {
    expect(
      parse(
        baseDatos({
          criticidad: null,
          estadoRespaldo: undefined,
          motor: '  ',
          version: '',
          puerto: null,
          rutaServidor: '',
          usuarioBd: null,
          servidorVirtualId: null,
          enContenedor: null,
          notas: '',
        }),
      ),
    ).toEqual({
      entidad: 'base_datos',
      datos: { nombre: 'Base de becas', proyectoId: 3, activo: true, respaldos: [] },
    });
  });

  it('keeps everything that was said, and «en contenedor» as No', () => {
    expect(
      parse(
        baseDatos({
          criticidad: { id: 2 },
          estadoRespaldo: { nombre: ' Sí ' },
          servidorVirtualId: 9,
          motor: ' PostgreSQL ',
          version: '14.9',
          puerto: '5432',
          enContenedor: false,
          rutaServidor: '/var/lib/postgresql',
          usuarioBd: 'becas_app',
          notas: 'Revisar',
          activo: false,
        }),
      ),
    ).toEqual({
      entidad: 'base_datos',
      datos: {
        nombre: 'Base de becas',
        proyectoId: 3,
        activo: false,
        respaldos: [],
        criticidad: { id: 2 },
        estadoRespaldo: { nombre: 'Sí' },
        servidorVirtualId: 9,
        motor: 'PostgreSQL',
        version: '14.9',
        puerto: '5432',
        enContenedor: false,
        rutaServidor: '/var/lib/postgresql',
        usuarioBd: 'becas_app',
        notas: 'Revisar',
      },
    });
  });

  it('keeps each respaldo with only the texts that came, trimmed', () => {
    const { datos } = parse(
      baseDatos({
        respaldos: [
          {
            nombre: ' Diario ',
            ubicacion: 'Servidor',
            ruta: '',
            frecuencia: null,
            notas: ' A las 2 ',
          },
          { ruta: '/respaldos' },
        ],
      }),
    ) as { datos: { respaldos: unknown[] } };
    expect(datos.respaldos).toEqual([
      { nombre: 'Diario', ubicacion: 'Servidor', notas: 'A las 2' },
      { ruta: '/respaldos' },
    ]);
  });
});

describe('what is required', () => {
  it('asks for the name, the proyecto and whether it is active, and says each one', () => {
    expect(fields(() => parse({}))).toEqual({
      nombre: expect.any(String),
      proyectoId: 'Elige un proyecto de la lista.',
      activo: 'Indica si está activa.',
    });
  });

  it('a body that is not an object is the same as an empty one', () => {
    for (const body of [null, 'texto', 7, [], undefined]) {
      expect(Object.keys(fields(() => parse(body))).sort()).toEqual([
        'activo',
        'nombre',
        'proyectoId',
      ]);
    }
  });

  it.each([0, -1, 1.5, '3', 2_147_483_648, null])('the proyecto %j is not valid', (valor) => {
    expect(conTexto('proyectoId', valor)).toEqual({ proyectoId: 'Elige un proyecto de la lista.' });
  });

  it.each([0, '5', 1.2, 2_147_483_648])('the virtual server %j is not valid', (valor) => {
    expect(conTexto('servidorVirtualId', valor)).toEqual({
      servidorVirtualId: 'Elige un servidor virtual de la lista.',
    });
  });
});

describe('the texts and the catalog', () => {
  it.each([
    ['motor', 50, 'El motor'],
    ['version', 30, 'La versión'],
    ['puerto', 20, 'El puerto'],
    ['rutaServidor', 255, 'La ruta en el servidor'],
    ['usuarioBd', 100, 'El usuario de la base de datos'],
  ])('«%s» can be %i characters and no more', (campo, max, etiqueta) => {
    expect(() => parse(baseDatos({ [campo]: 'x'.repeat(max) }))).not.toThrow();
    expect(conTexto(campo, 'x'.repeat(max + 1))).toEqual({
      [campo]: `${etiqueta} no puede pasar de ${max} caracteres.`,
    });
  });

  it('a text that is not a text is refused under its field', () => {
    expect(conTexto('motor', 5)).toEqual({ motor: 'Escribe un texto.' });
    expect(conTexto('puerto', ['5432'])).toEqual({ puerto: 'Escribe un texto.' });
  });

  it('«en contenedor» is a yes/no and nothing else', () => {
    expect(conTexto('enContenedor', 'si')).toEqual({ enContenedor: 'Indica Sí o No.' });
    expect(conTexto('enContenedor', 1)).toEqual({ enContenedor: 'Indica Sí o No.' });
  });

  it('the state of the respaldo is chosen or typed, and an id that is not valid is refused', () => {
    expect(conTexto('estadoRespaldo', { id: 0 })).toEqual({
      estadoRespaldo: 'Elige un estado de respaldo de la lista.',
    });
    expect(conTexto('estadoRespaldo', { nombre: '   ' })).toEqual({
      estadoRespaldo: expect.any(String),
    });
    expect(conTexto('criticidad', { id: 'x' })).toEqual({
      criticidad: 'Elige una criticidad de la lista.',
    });
  });

  it('the notes have their top', () => {
    expect(conTexto('notas', 'n'.repeat(4001))).toEqual({ notas: expect.any(String) });
  });

  it('the active flag has to be a boolean', () => {
    expect(conTexto('activo', 'si')).toEqual({ activo: 'Indica si está activa.' });
  });
});

describe('the respaldos', () => {
  const respaldos = (valor: unknown) => fields(() => parse(baseDatos({ respaldos: valor })));

  it('are a list: anything else is refused under «respaldos»', () => {
    for (const valor of ['uno', 5, { nombre: 'x' }, true]) {
      expect(respaldos(valor)).toEqual({ respaldos: 'Los respaldos no tienen un formato válido.' });
    }
  });

  it('are ten at most', () => {
    const fila = { nombre: 'Uno' };
    expect(() => parse(baseDatos({ respaldos: Array(10).fill(fila) }))).not.toThrow();
    expect(respaldos(Array(11).fill(fila))).toEqual({
      respaldos: 'Se pueden agregar hasta 10 respaldos.',
    });
  });

  it('a row with nothing in it is refused under its own row', () => {
    expect(respaldos([{ nombre: 'Uno' }, {}, { nombre: '  ', ruta: '' }])).toEqual({
      'respaldos.1': 'Escribe al menos un dato del respaldo o quita la fila.',
      'respaldos.2': 'Escribe al menos un dato del respaldo o quita la fila.',
    });
    expect(respaldos([null])).toEqual({
      'respaldos.0': 'Escribe al menos un dato del respaldo o quita la fila.',
    });
  });

  it.each([
    ['nombre', 150, 'El nombre del respaldo'],
    ['ubicacion', 255, 'La ubicación'],
    ['ruta', 255, 'La ruta'],
    ['frecuencia', 50, 'La frecuencia'],
  ])(
    '«%s» of a respaldo can be %i characters, and the error says its row',
    (campo, max, etiqueta) => {
      expect(() => parse(baseDatos({ respaldos: [{ [campo]: 'x'.repeat(max) }] }))).not.toThrow();
      expect(respaldos([{ nombre: 'Bien' }, { [campo]: 'x'.repeat(max + 1) }])).toEqual({
        [`respaldos.1.${campo}`]: `${etiqueta} no puede pasar de ${max} caracteres.`,
      });
    },
  );

  it('the notes of a respaldo have their top, and a text that is not a text is refused in its row', () => {
    expect(respaldos([{ notas: 'n'.repeat(4001) }])).toEqual({
      'respaldos.0.notas': expect.any(String),
    });
    expect(respaldos([{ ruta: 5 }])).toEqual({ 'respaldos.0.ruta': 'Escribe un texto.' });
  });

  it('the errors of the base and of its respaldos come together', () => {
    expect(
      fields(() => parse(baseDatos({ proyectoId: 0, respaldos: [{}], motor: 'x'.repeat(51) }))),
    ).toEqual({
      proyectoId: 'Elige un proyecto de la lista.',
      motor: expect.any(String),
      'respaldos.0': 'Escribe al menos un dato del respaldo o quita la fila.',
    });
  });
});
