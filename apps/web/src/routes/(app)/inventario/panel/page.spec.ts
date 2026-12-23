import { render, screen, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '#lib/api/client.ts';
import Pagina from './+page.svelte';

const get = vi.hoisted(() => vi.fn());
vi.mock('#lib/api/client.ts', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  api: { get },
}));

beforeEach(() => {
  get.mockReset();
  get.mockResolvedValue({
    totalAplicaciones: 8,
    enContenedores: 5,
    incompletas: 2,
    porDespliegue: [
      { id: 1, nombre: 'Contenedores', total: 5 },
      { id: null, nombre: 'Sin especificar', total: 3 },
    ],
    porCriticidad: [{ id: 1, nombre: 'Alta (Tier 2)', total: 8 }],
  });
});

describe('Panel de indicadores', () => {
  it('shows the three cards, with the links to the listing', async () => {
    render(Pagina);
    const total = await screen.findByRole('link', { name: /Total de aplicaciones/ });
    expect(total.getAttribute('href')).toBe('/inventario/aplicaciones');
    expect(total.textContent).toContain('8');
    expect(screen.getByText('63 % del total')).toBeTruthy();
    const incompletas = screen.getByRole('link', { name: /Registros incompletos/ });
    expect(incompletas.getAttribute('href')).toBe('/inventario/aplicaciones?pendientes=1');
    expect(get).toHaveBeenCalledWith('/inventario/indicadores');
  });

  it('shows the two charts, with what has no value', async () => {
    render(Pagina);
    const despliegue = within(
      await screen.findByRole('region', { name: 'Aplicaciones por tipo de despliegue' }),
    );
    expect(despliegue.getByText('Sin especificar')).toBeTruthy();
    expect(despliegue.getByText('Total: 8 aplicaciones')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Aplicaciones por criticidad' })).toBeTruthy();
  });

  it('says why it could not load', async () => {
    get.mockRejectedValue(new ApiError(403, 'forbidden', 'No tienes permiso.'));
    render(Pagina);
    expect(await screen.findByText('No tienes permiso.')).toBeTruthy();
  });
});
