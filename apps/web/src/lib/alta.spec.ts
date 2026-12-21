// The call of the alta (HU-07): the address and the body that go to the API.
import { describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '#lib/api/client.ts';
import { crearRegistro } from './alta.ts';

describe('crearRegistro', () => {
  it.each(['red', 'vlan'] as const)(
    'posts to /inventario/%s with the data as they are',
    async (entidad) => {
      const post = vi.fn().mockResolvedValue({ id: 9 });
      const datos = { nombre: 'X', forti: { id: 1 }, activo: true };
      await expect(
        crearRegistro(entidad, datos, { post } as unknown as ApiClient),
      ).resolves.toEqual({
        id: 9,
      });
      expect(post).toHaveBeenCalledWith(`/inventario/${entidad}`, datos);
    },
  );
});
