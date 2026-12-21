// Where the options of the filters come from (HU-16.3).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listarValores } from '#lib/catalogos.ts';
import { pedirListado } from '#lib/listado.ts';
import { pedirOpciones } from './listado-opciones.ts';

vi.mock('#lib/catalogos.ts', () => ({ listarValores: vi.fn() }));
vi.mock('#lib/listado.ts', () => ({ pedirListado: vi.fn() }));

beforeEach(() => {
  vi.mocked(listarValores).mockReset();
  vi.mocked(pedirListado).mockReset();
});

describe('pedirOpciones', () => {
  it('a fixed list is what it says, with no request', async () => {
    const opciones = [{ valor: 'asignada', etiqueta: 'Asignada' }];
    expect(await pedirOpciones({ tipo: 'fija', opciones })).toBe(opciones);
    expect(listarValores).not.toHaveBeenCalled();
    expect(pedirListado).not.toHaveBeenCalled();
  });

  it('a catalog gives all its values, the deactivated ones too, by id', async () => {
    vi.mocked(listarValores).mockResolvedValue([
      { id: 4, nombre: 'Ubuntu 22.04', activo: true, enUso: 3, eliminable: false },
      { id: 9, nombre: 'CentOS 6', activo: false, enUso: 0, eliminable: true },
    ]);
    expect(await pedirOpciones({ tipo: 'catalogo', catalogo: 'sistema_operativo' })).toEqual([
      { valor: '4', etiqueta: 'Ubuntu 22.04' },
      { valor: '9', etiqueta: 'CentOS 6' },
    ]);
    expect(listarValores).toHaveBeenCalledWith('sistema_operativo', {}, undefined);
  });

  it('another listing gives its records by name, from all of them', async () => {
    vi.mocked(pedirListado).mockResolvedValue({
      filas: [
        { id: 2, estado: 'activo', eliminado: false, pendientes: [], nombre: 'Red de usuarios' },
        {
          id: 1,
          estado: 'inactivo',
          eliminado: false,
          pendientes: [],
          nombre: 'Red de servidores',
        },
      ],
      total: 2,
      pagina: 1,
      tamano: 'todos',
      truncado: false,
    });
    expect(await pedirOpciones({ tipo: 'listado', entidad: 'red' })).toEqual([
      { valor: '2', etiqueta: 'Red de usuarios' },
      { valor: '1', etiqueta: 'Red de servidores' },
    ]);
    expect(pedirListado).toHaveBeenCalledWith(
      'red',
      { tamano: 'todos', orden: 'nombre' },
      undefined,
    );
  });

  it('lets the error of the API through, for the screen to decide', async () => {
    vi.mocked(listarValores).mockRejectedValue(new Error('boom'));
    await expect(pedirOpciones({ tipo: 'catalogo', catalogo: 'forti' })).rejects.toThrow('boom');
  });
});
