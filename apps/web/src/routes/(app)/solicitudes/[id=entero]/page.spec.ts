// The detail of my solicitud (HU-23, HU-40): the chain of each tarjeta, the history with the reason of a pause and what
// is said when it is not there.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SolicitudDetalle } from '@inventario/shared';
import { ApiError } from '#lib/api/client.ts';
import DialogHost from '#lib/components/feedback/DialogHost.svelte';
import Page from './+page.svelte';

const api = vi.hoisted(() => ({ pedir: vi.fn(), cancelar: vi.fn() }));
vi.mock('#lib/solicitud-cancelacion.ts', async (original) => ({
  ...(await original<typeof import('#lib/solicitud-cancelacion.ts')>()),
  cancelarSolicitud: api.cancelar,
}));
vi.mock('$app/state', () => ({ page: { params: { id: '7' } } }));
vi.mock('#lib/solicitud-detalle.ts', () => ({ pedirSolicitud: api.pedir }));

const solicitud: SolicitudDetalle = {
  id: 7,
  folio: 'SOL-2026-0007',
  version: 3,
  proyecto: 'Becas',
  numOficio: 'OF-7',
  fecha: '2026-12-22',
  fechaOficio: null,
  estado: 'pendiente',
  encargado: 'Luis DBA',
  cerradaEl: null,
  dependencia: 'Secretaría',
  area: null,
  responsable: 'Ana',
  comentarios: null,
  tarjetas: [
    { id: 1, tipo: 'api', nombre: 'API', creado: false, servicio: null },
    {
      id: 2,
      tipo: 'base_datos',
      nombre: 'BD',
      creado: true,
      servicio: { servidorVirtual: 'vm-becas-01', ip: '192.0.2.21' },
    },
  ],
  historial: [
    { id: 1, estado: 'solicitado', fecha: '2026-12-22', motivo: null },
    { id: 2, estado: null, fecha: '2026-12-23', motivo: null },
    { id: 3, estado: 'pendiente', fecha: '2026-12-24', motivo: 'Falta disco.' },
  ],
};

// With braces: a function returned by beforeEach would be called as its cleanup
beforeEach(() => {
  api.pedir.mockReset();
  api.cancelar.mockReset();
});

describe('the detail of my solicitud', () => {
  it('shows the data, each servicio with its server and IP, and the history', async () => {
    api.pedir.mockResolvedValue(solicitud);
    render(Page);
    expect(await screen.findByRole('heading', { name: 'SOL-2026-0007' })).toBeTruthy();
    expect(api.pedir).toHaveBeenCalledWith(7);
    expect(screen.getByText('Solicitud en pausa. Motivo: Falta disco.')).toBeTruthy();
    const filas = within(screen.getByRole('table')).getAllByRole('row');
    expect(filas[1]!.textContent).toContain('Sin crear');
    expect(filas[2]!.textContent).toMatch(/Creado.*vm-becas-01.*192\.0\.2\.21/s);
    const historial = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(historial).toHaveLength(3);
    expect(historial[1]!.textContent).toContain('Editada');
    expect(historial[2]!.textContent).toContain('Motivo: Falta disco.');
  });

  it('says that it is not there', async () => {
    api.pedir.mockRejectedValue(new ApiError(404, 'not_found', 'No existe.'));
    render(Page);
    expect(await screen.findByRole('heading', { name: 'Registro no encontrado' })).toBeTruthy();
  });
});

describe('cancelling from the detail (HU-25)', () => {
  const abrirDialogo = async () => {
    render(DialogHost);
    render(Page);
    await fireEvent.click(await screen.findByRole('button', { name: 'Cancelar solicitud' }));
    return within(await screen.findByRole('dialog'));
  };

  it('requires a reason once it was taken, sends it and reads it again', async () => {
    api.pedir.mockResolvedValue(solicitud);
    api.cancelar.mockResolvedValue({ id: 7, version: 4 });
    const dialogo = await abrirDialogo();
    const confirmar = dialogo.getByRole('button', { name: 'Cancelar solicitud' });
    expect((confirmar as HTMLButtonElement).disabled).toBe(true);
    await fireEvent.input(dialogo.getByLabelText(/^Motivo/), { target: { value: 'Ya no' } });
    await fireEvent.click(confirmar);
    await waitFor(() => expect(api.cancelar).toHaveBeenCalledWith(7, 3, 'Ya no'));
    await waitFor(() => expect(api.pedir).toHaveBeenCalledTimes(2));
  });

  it('a closed one has neither «Editar» nor «Cancelar solicitud»', async () => {
    api.pedir.mockResolvedValue({ ...solicitud, estado: 'cancelado', cerradaEl: '2026-12-24' });
    render(Page);
    await screen.findByRole('heading', { name: 'SOL-2026-0007' });
    expect(screen.queryByRole('button', { name: 'Cancelar solicitud' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Editar' })).toBeNull();
  });
});
