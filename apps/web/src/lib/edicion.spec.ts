// Editing in the browser (HU-49): the two calls to the API and how a form reads what it starts with.
import { describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '#lib/api/client.ts';
import {
  elegidoInicial,
  guardarEdicion,
  pedirEdicion,
  sinoInicial,
  textoInicial,
} from './edicion.ts';

describe('the calls', () => {
  it('asks for what the form starts with at the route of the record', async () => {
    const get = vi.fn(async () => ({ id: 12 }));
    await pedirEdicion('host_fisico', 12, { get } as unknown as ApiClient);
    expect(get).toHaveBeenCalledWith('/inventario/host_fisico/12/edicion');
  });

  it('saves the data with the moment that the form was given', async () => {
    const put = vi.fn(async () => ({ id: 12 }));
    await guardarEdicion('ip', 12, { direccion: '10.0.0.9' }, '2026-12-21T20:15:03.123Z', {
      put,
    } as unknown as ApiClient);
    expect(put).toHaveBeenCalledWith('/inventario/ip/12', {
      direccion: '10.0.0.9',
      actualizadoEn: '2026-12-21T20:15:03.123Z',
    });
  });
});

describe('what a field starts with', () => {
  const valores = {
    nombre: 'host-01',
    cpu: 8,
    ipId: { id: 31, valor: '10.9.1.10' },
    migrarNube: true,
    vacio: null,
  };

  it('a text, or a number written as text, or empty', () => {
    expect(textoInicial(valores, 'nombre')).toBe('host-01');
    expect(textoInicial(valores, 'cpu')).toBe('8');
    expect(textoInicial(valores, 'vacio')).toBe('');
    expect(textoInicial(valores, 'noExiste')).toBe('');
    expect(textoInicial(undefined, 'nombre')).toBe('');
  });

  it('what was chosen from a list, with its name, or nothing', () => {
    expect(elegidoInicial(valores, 'ipId')).toEqual({ id: 31, valor: '10.9.1.10' });
    expect(elegidoInicial(valores, 'vacio')).toBeNull();
    expect(elegidoInicial(valores, 'nombre')).toBeNull();
    expect(elegidoInicial(undefined, 'ipId')).toBeNull();
  });

  it('a yes/no, or the default of the alta', () => {
    expect(sinoInicial(valores, 'migrarNube', false)).toBe(true);
    expect(sinoInicial(valores, 'noExiste', true)).toBe(true);
    expect(sinoInicial(undefined, 'migrarNube', false)).toBe(false);
  });
});
