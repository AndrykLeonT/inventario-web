// Activate or inactivate in the browser (HU-45): the call to the API and the words of the confirmation.
import { describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '#lib/api/client.ts';
import { AVISO_ESTADO, cambiarEstado, confirmacionDeEstado } from './estado.ts';

describe('cambiarEstado', () => {
  it('sends the new state to the route of the record and gives back the answer', async () => {
    const patch = vi.fn(async () => ({ id: 12, estado: 'inactivo' }));
    const cliente = { patch } as unknown as ApiClient;
    await expect(cambiarEstado('servidor_virtual', 12, false, cliente)).resolves.toEqual({
      id: 12,
      estado: 'inactivo',
    });
    expect(patch).toHaveBeenCalledWith('/inventario/servidor_virtual/12/estado', { activo: false });
    await cambiarEstado('ip', 3, true, cliente);
    expect(patch).toHaveBeenLastCalledWith('/inventario/ip/3/estado', { activo: true });
  });
});

describe('confirmacionDeEstado', () => {
  it('asks to inactivate with the kind and the name, and says that it is kept', () => {
    const texto = confirmacionDeEstado('Servidor virtual', 'vm-db-01', false);
    expect(texto.title).toBe('¿Inactivar servidor virtual «vm-db-01»?');
    expect(texto.description).toContain('Se conserva con todos sus datos');
    expect(texto.confirmLabel).toBe('Inactivar');
  });

  it('asks to activate', () => {
    const texto = confirmacionDeEstado('IP', '10.0.0.9', true);
    expect(texto.title).toBe('¿Activar ip «10.0.0.9»?');
    expect(texto.confirmLabel).toBe('Activar');
  });

  it('the notices say what happened', () => {
    expect(AVISO_ESTADO).toEqual({ activo: 'Registro activado', inactivo: 'Registro inactivado' });
  });
});
