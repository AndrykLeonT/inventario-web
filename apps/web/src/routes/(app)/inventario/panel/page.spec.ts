import { render, screen, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '#lib/api/client.ts';
import Pagina from './+page.svelte';

const get = vi.hoisted(() => vi.fn());
vi.mock('#lib/api/client.ts', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  api: { get },
}));

const inventario = {
  totalAplicaciones: 8,
  enContenedores: 5,
  incompletas: 2,
  porDespliegue: [
    { id: 1, nombre: 'Contenedores', total: 5 },
    { id: null, nombre: 'Sin especificar', total: 3 },
  ],
  porCriticidad: [{ id: 1, nombre: 'Alta (Tier 2)', total: 8 }],
};
const solicitudes = {
  porEstado: [{ estado: 'solicitado', total: 3 }],
  porEncargado: [
    { id: 1, nombre: 'Luis', activo: true, total: 1 },
    { id: 2, nombre: 'Rosa', activo: false, total: 4 },
  ],
};

beforeEach(() => {
  get.mockReset();
  get.mockImplementation(async (ruta: string) =>
    ruta === '/solicitudes/indicadores' ? solicitudes : inventario,
  );
});

const panel = (rol = 'trabajador') =>
  render(Pagina, { props: { data: { usuario: { rol } } as never } });

describe('Panel de indicadores', () => {
  it('shows the three cards, with the links to the listing', async () => {
    panel();
    const total = await screen.findByRole('link', { name: /Total de aplicaciones/ });
    expect(total.getAttribute('href')).toBe('/inventario/aplicaciones');
    expect(total.textContent).toContain('8');
    expect(screen.getByText('63 % del total')).toBeTruthy();
    const incompletas = screen.getByRole('link', { name: /Registros incompletos/ });
    expect(incompletas.getAttribute('href')).toBe('/inventario/aplicaciones?pendientes=1');
    expect(get).toHaveBeenCalledWith('/inventario/indicadores');
  });

  it('shows the two charts, with what has no value', async () => {
    panel();
    const despliegue = within(
      await screen.findByRole('region', { name: 'Aplicaciones por tipo de despliegue' }),
    );
    expect(despliegue.getByText('Sin especificar')).toBeTruthy();
    expect(despliegue.getByText('Total: 8 aplicaciones')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Aplicaciones por criticidad' })).toBeTruthy();
  });

  it('says why it could not load', async () => {
    get.mockRejectedValue(new ApiError(403, 'forbidden', 'No tienes permiso.'));
    panel();
    expect(await screen.findByText('No tienes permiso.')).toBeTruthy();
  });

  it('does not show the DBA the solicitudes, nor asks for them', async () => {
    panel('trabajador');
    await screen.findByRole('link', { name: /Total de aplicaciones/ });
    expect(screen.queryByRole('region', { name: 'Solicitudes' })).toBeNull();
    expect(get).not.toHaveBeenCalledWith('/solicitudes/indicadores');
  });

  it('shows the administrador the solicitudes by state and by encargado', async () => {
    panel('administrador');
    const tarjeta = within(screen.getByRole('region', { name: 'Solicitudes' }));
    expect(await tarjeta.findByText('Solicitado (sin asignar)')).toBeTruthy();
    expect(tarjeta.getByText('Rosa (inactivo)')).toBeTruthy();
    expect(tarjeta.getByRole('row', { name: /Luis/ }).textContent).toMatch(/1\s+solicitud$/);
    expect(tarjeta.getByRole('row', { name: /Rosa/ }).textContent).toMatch(/4\s+solicitudes$/);
  });
});
