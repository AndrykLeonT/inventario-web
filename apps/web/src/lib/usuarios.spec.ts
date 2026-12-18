import { describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '#lib/api/client.ts';
import {
  actualizarUsuario,
  cambiarEstado,
  crearUsuario,
  listarUsuarios,
  obtenerUsuario,
  restablecerContrasena,
} from './usuarios.ts';

const client = () =>
  ({
    get: vi.fn(async () => []),
    post: vi.fn(async () => ({})),
    put: vi.fn(async () => undefined),
    patch: vi.fn(async () => ({})),
  }) as unknown as ApiClient;

describe('usuarios', () => {
  it('lists with only the filters that were chosen, and trims the search', async () => {
    const c = client();
    await listarUsuarios({}, c);
    expect(c.get).toHaveBeenLastCalledWith('/usuarios');
    await listarUsuarios({ buscar: '  José  Pérez ', rol: 'trabajador', estado: '' }, c);
    expect(c.get).toHaveBeenLastCalledWith('/usuarios?buscar=Jos%C3%A9++P%C3%A9rez&rol=trabajador');
    await listarUsuarios({ buscar: '   ', rol: '', estado: 'inactivo' }, c);
    expect(c.get).toHaveBeenLastCalledWith('/usuarios?estado=inactivo');
  });

  it('reads, creates and edits a user on their own routes', async () => {
    const c = client();
    await obtenerUsuario(7, c);
    expect(c.get).toHaveBeenLastCalledWith('/usuarios/7');
    const nuevo = {
      nombreCompleto: 'Ana Torres',
      usuario: 'atorres',
      rol: 'programador' as const,
      contrasena: 'Clave-inicial-1',
    };
    await crearUsuario(nuevo, c);
    expect(c.post).toHaveBeenCalledWith('/usuarios', nuevo);
    await actualizarUsuario(7, { nombreCompleto: 'Ana T.' }, c);
    expect(c.patch).toHaveBeenCalledWith('/usuarios/7', { nombreCompleto: 'Ana T.' });
  });

  it('resets the password and changes the state, with the password of the administrator only when there is one', async () => {
    const c = client();
    await restablecerContrasena(7, 'Temporal-123456', c);
    expect(c.put).toHaveBeenLastCalledWith('/usuarios/7/contrasena', {
      contrasena: 'Temporal-123456',
    });
    await cambiarEstado(7, false, undefined, c);
    expect(c.put).toHaveBeenLastCalledWith('/usuarios/7/estado', { activo: false });
    await cambiarEstado(7, false, 'Clave-admin-1', c);
    expect(c.put).toHaveBeenLastCalledWith('/usuarios/7/estado', {
      activo: false,
      contrasenaAdministrador: 'Clave-admin-1',
    });
  });
});
