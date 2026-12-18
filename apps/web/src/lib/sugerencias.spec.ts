import { describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '#lib/api/client.ts';
import { pedirParecido, pedirSugerencias } from './sugerencias.ts';

const client = () => ({ get: vi.fn(async () => []) }) as unknown as ApiClient;

describe('sugerencias', () => {
  it('asks for the suggestions of an entity with the text trimmed', async () => {
    const c = client();
    await pedirSugerencias('proyecto', '  Sistema de b ', {}, c);
    expect(c.get).toHaveBeenLastCalledWith('/sugerencias?entidad=proyecto&q=Sistema+de+b');
  });

  it('with nothing typed it asks for the first ones, without a search text', async () => {
    const c = client();
    await pedirSugerencias('criticidad', '   ', {}, c);
    expect(c.get).toHaveBeenLastCalledWith('/sugerencias?entidad=criticidad');
  });

  it('sends the dependencia of an area and the limit, never above what the API accepts', async () => {
    const c = client();
    await pedirSugerencias('area', 'sis', { dependenciaId: 3, limite: 500 }, c);
    expect(c.get).toHaveBeenLastCalledWith(
      '/sugerencias?entidad=area&q=sis&limite=20&dependencia_id=3',
    );
  });

  it('asks for the similar ones on their own route', async () => {
    const c = client();
    await pedirParecido('area', 'Sistemas', 3, c);
    expect(c.get).toHaveBeenLastCalledWith(
      '/sugerencias/parecido?entidad=area&q=Sistemas&dependencia_id=3',
    );
    await pedirParecido('proyecto', 'Sistema de beca', undefined, c);
    expect(c.get).toHaveBeenLastCalledWith(
      '/sugerencias/parecido?entidad=proyecto&q=Sistema+de+beca',
    );
  });

  it('escapes what was typed', async () => {
    const c = client();
    await pedirSugerencias('proyecto', 'a&b=c#d', {}, c);
    expect(c.get).toHaveBeenLastCalledWith('/sugerencias?entidad=proyecto&q=a%26b%3Dc%23d');
  });
});
