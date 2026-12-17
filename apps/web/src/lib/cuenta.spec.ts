import { describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '#lib/api/client.ts';
import { cambiarContrasena, cambiarUsuario, obtenerCuenta } from './cuenta.ts';

const client = () =>
  ({
    get: vi.fn(async () => ({ nombreCompleto: 'Luis', usuario: 'lmendoza', rol: 'trabajador' })),
    put: vi.fn(async () => undefined),
  }) as unknown as ApiClient;

describe('cuenta', () => {
  it('reads the account, and sends the password and the name of user to their own routes', async () => {
    const c = client();
    await expect(obtenerCuenta(c)).resolves.toMatchObject({ usuario: 'lmendoza' });
    expect(c.get).toHaveBeenCalledWith('/cuenta');
    await cambiarContrasena('vieja-123456', 'nueva-123456', c);
    expect(c.put).toHaveBeenCalledWith('/cuenta/contrasena', {
      actual: 'vieja-123456',
      nueva: 'nueva-123456',
    });
    await cambiarUsuario('luis.m', c);
    expect(c.put).toHaveBeenCalledWith('/cuenta/usuario', { usuario: 'luis.m' });
  });
});
