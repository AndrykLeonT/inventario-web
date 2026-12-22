import { render, screen, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Pagina from './+page.svelte';

const get = vi.hoisted(() => vi.fn());
vi.mock('#lib/api/client.ts', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  api: { get },
}));

const solicitud = { id: 7, folio: 'SOL-0007', proyecto: 'Becas', programador: 'Ana' };

beforeEach(() => {
  get.mockReset();
  get.mockImplementation(async (ruta: string) => {
    if (ruta === '/solicitudes/asignadas') {
      return [
        {
          ...solicitud,
          estado: 'asignado',
          fechaAsignacion: '2026-12-20',
          horaAsignacion: '09:20',
        },
      ];
    }
    if (ruta.startsWith('/solicitudes/bandeja')) return { filas: [], total: 0 };
    if (ruta.startsWith('/listados/')) return { filas: [], total: 3 };
    return [
      {
        entidad: 'api',
        id: 4,
        nombre: 'API de citas',
        fecha: '2020-01-01',
        color: 'rojo',
        solicitudCancelada: true,
        proyecto: 'Citas',
        solicito: 'Ana',
      },
    ];
  });
});

const inicio = (rol: string) => render(Pagina, { props: { data: { usuario: { rol } } as never } });

describe('Inicio', () => {
  it('shows the DBA their own solicitudes and what is about to expire', async () => {
    inicio('trabajador');
    const vencer = within(screen.getByRole('region', { name: 'Servicios por vencer' }));
    const fila = await vencer.findByRole('link', { name: /API de citas/ });
    expect(fila.getAttribute('href')).toBe('/inventario/apis/4');
    expect(fila.textContent).toContain('Solicitud cancelada');
    const tarjeta = await screen.findByRole('link', { name: /SOL-0007/ });
    expect(tarjeta.textContent).toContain('20 dic 2026 · 09:20 h');
    const todas = screen.getAllByRole('link', { name: /Ver todas/ });
    expect(todas.map((a) => a.getAttribute('href'))).toEqual([
      '/solicitudes/asignadas',
      '/solicitudes/en-curso',
    ]);
    expect(screen.queryByRole('region', { name: 'Sin asignar' })).toBeNull();
    expect(get).not.toHaveBeenCalledWith(expect.stringContaining('/solicitudes/bandeja'));
  });

  it('gives the administrador the ones without anybody assigned', () => {
    inicio('administrador');
    expect(screen.getByRole('region', { name: 'Sin asignar' })).toBeTruthy();
    expect(get).toHaveBeenCalledWith(expect.stringContaining('estado=solicitado'));
  });
});
