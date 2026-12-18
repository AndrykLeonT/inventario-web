import { describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '#lib/api/client.ts';
import {
  cambiarEstadoValor,
  crearValor,
  eliminarValor,
  listarResumen,
  listarValores,
  renombrarValor,
} from './catalogos.ts';

const client = () =>
  ({
    get: vi.fn(async () => []),
    post: vi.fn(async () => ({})),
    put: vi.fn(async () => ({})),
    patch: vi.fn(async () => ({})),
    delete: vi.fn(async () => undefined),
  }) as unknown as ApiClient;

describe('catalogos', () => {
  it('reads the side selector', async () => {
    const c = client();
    await listarResumen(c);
    expect(c.get).toHaveBeenLastCalledWith('/catalogos');
  });

  it('lists with only the filters that were chosen, and trims the search', async () => {
    const c = client();
    await listarValores('sistema_operativo', {}, c);
    expect(c.get).toHaveBeenLastCalledWith('/catalogos/sistema_operativo');
    await listarValores('sistema_operativo', { buscar: '  Cent OS ', estado: 'activo' }, c);
    expect(c.get).toHaveBeenLastCalledWith(
      '/catalogos/sistema_operativo?buscar=Cent+OS&estado=activo',
    );
    await listarValores('area', { buscar: '   ', estado: '', dependenciaId: 3 }, c);
    expect(c.get).toHaveBeenLastCalledWith('/catalogos/area?dependencia_id=3');
  });

  it('adds, renames, changes the state and deletes a value on its own routes', async () => {
    const c = client();
    await crearValor('criticidad', { nombre: 'Media' }, c);
    expect(c.post).toHaveBeenLastCalledWith('/catalogos/criticidad', { nombre: 'Media' });
    await crearValor('area', { nombre: 'Sistemas', dependenciaId: 2 }, c);
    expect(c.post).toHaveBeenLastCalledWith('/catalogos/area', {
      nombre: 'Sistemas',
      dependenciaId: 2,
    });
    await renombrarValor('forti', 4, 'Forti 2', c);
    expect(c.patch).toHaveBeenLastCalledWith('/catalogos/forti/4', { nombre: 'Forti 2' });
    await cambiarEstadoValor('forti', 4, false, c);
    expect(c.put).toHaveBeenLastCalledWith('/catalogos/forti/4/estado', { activo: false });
    await eliminarValor('forti', 4, c);
    expect(c.delete).toHaveBeenLastCalledWith('/catalogos/forti/4');
  });
});
