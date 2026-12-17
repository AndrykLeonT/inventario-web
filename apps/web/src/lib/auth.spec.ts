import { describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '#lib/api/client.ts';
import { cerrarSesion, iniciarSesion } from './auth.ts';

function clientAnswering(answer: unknown): ApiClient {
  return { post: vi.fn(async () => answer) } as unknown as ApiClient;
}

describe('iniciarSesion', () => {
  it.each([
    ['programador', '/mis-solicitudes'],
    ['trabajador', '/'],
    ['administrador', '/'],
  ])('the %s lands on %s', async (rol, destino) => {
    const client = clientAnswering({
      id: 1,
      nombreCompleto: 'X',
      rol,
      debeCambiarContrasena: false,
    });
    await expect(iniciarSesion('lmendoza', 'secreta', client)).resolves.toBe(destino);
    expect(client.post).toHaveBeenCalledWith('/auth/login', {
      usuario: 'lmendoza',
      contrasena: 'secreta',
    });
  });
});

describe('cerrarSesion', () => {
  it('asks the API to close the session', async () => {
    const client = clientAnswering(undefined);
    await cerrarSesion(client);
    expect(client.post).toHaveBeenCalledWith('/auth/logout');
  });
});
