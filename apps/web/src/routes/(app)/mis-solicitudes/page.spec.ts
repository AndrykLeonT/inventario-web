// "Mis solicitudes" (HU-22): the two views, the filter by state and what is said when there is nothing.
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SolicitudResumen } from '@inventario/shared';
import { ApiError } from '#lib/api/client.ts';
import Page from './+page.svelte';

const api = vi.hoisted(() => ({ pedir: vi.fn() }));
vi.mock('#lib/mis-solicitudes.ts', async (original) => ({
  ...(await original<typeof import('#lib/mis-solicitudes.ts')>()),
  pedirMisSolicitudes: api.pedir,
}));

const fila = (id: number, extra: Partial<SolicitudResumen> = {}): SolicitudResumen => ({
  id,
  folio: `SOL-2026-000${id}`,
  proyecto: `Proyecto ${id}`,
  numOficio: `OF-${id}`,
  fecha: '2026-12-22',
  estado: 'solicitado',
  encargado: null,
  cerradaEl: null,
  ...extra,
});
const folios = () =>
  within(screen.getByRole('table'))
    .queryAllByText(/^SOL-/)
    .map((celda) => celda.textContent);

beforeEach(() => api.pedir.mockReset());

describe('Mis solicitudes', () => {
  it('separates the closed ones and filters by state', async () => {
    api.pedir.mockResolvedValue([
      fila(1),
      fila(2, { estado: 'en_curso', encargado: 'Luis DBA' }),
      fila(3, { estado: 'cancelado', cerradaEl: '2026-12-23', proyecto: null }),
    ]);
    render(Page);
    await screen.findByRole('table');
    expect(folios()).toEqual(['SOL-2026-0001', 'SOL-2026-0002']);
    expect(screen.getByText('Sin asignar')).toBeTruthy();
    expect(screen.getByText('22/12/2026', { selector: 'tr:first-child td' })).toBeTruthy();

    await fireEvent.change(screen.getByLabelText('Filtrar por estado'), {
      target: { value: 'en_curso' },
    });
    expect(folios()).toEqual(['SOL-2026-0002']);

    await fireEvent.click(screen.getByRole('button', { name: 'Finalizadas y canceladas' }));
    expect(folios()).toEqual(['SOL-2026-0003']);
    expect(screen.getByText('23/12/2026')).toBeTruthy();
    expect(screen.getByText('Proyecto no disponible')).toBeTruthy();
  });

  it('says when there are none', async () => {
    api.pedir.mockResolvedValue([]);
    render(Page);
    expect(await screen.findByText('Aún no has enviado solicitudes')).toBeTruthy();
  });

  it('offers to try again after an error', async () => {
    api.pedir
      .mockRejectedValueOnce(new ApiError(0, 'network_error', 'No hay conexión.'))
      .mockResolvedValueOnce([fila(1)]);
    render(Page);
    await fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('table')).toBeTruthy();
  });
});
