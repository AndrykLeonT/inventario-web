// The tray of the administrador (HU-26): what is asked follows the address, «Sin asignar» asks only the new ones and
// the filters go to the address.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BandejaRespuesta } from '@inventario/shared';
import Bandeja from '#lib/components/solicitud/BandejaSolicitudes.svelte';

const api = vi.hoisted(() => ({
  asignar: vi.fn(),
  pedir: vi.fn(),
  goto: vi.fn(),
  url: { current: new URL('http://localhost/solicitudes') },
}));
vi.mock('$app/state', () => ({
  page: {
    get url() {
      return api.url.current;
    },
  },
}));
vi.mock('#lib/solicitud-asignacion.ts', () => ({
  asignarSolicitud: api.asignar,
  pedirEncargados: vi.fn(async () => [
    { id: 3, nombre: 'Luis DBA', carga: 1 },
    { id: 4, nombre: 'Rosa DBA', carga: 0 },
  ]),
}));
vi.mock('$app/navigation', () => ({ goto: api.goto }));
vi.mock('#lib/solicitud-bandeja.ts', async (original) => ({
  ...(await original<typeof import('#lib/solicitud-bandeja.ts')>()),
  pedirBandeja: api.pedir,
  pedirOpcionesBandeja: vi.fn(async () => ({
    encargados: [{ id: 3, nombre: 'Luis DBA' }],
    programadores: [{ id: 6, nombre: 'Ana' }],
  })),
}));

const respuesta: BandejaRespuesta = {
  filas: [
    {
      id: 1,
      folio: 'SOL-2026-0001',
      proyecto: 'Becas',
      programador: 'Ana',
      numOficio: 'OF-1',
      fecha: '2026-12-22',
      estado: 'solicitado',
      encargado: null,
      hora: '08:30',
      encargadoId: null,
      version: 1,
      cerradaEl: null,
    },
  ],
  total: 1,
  pagina: 1,
  tamano: 12,
  truncado: false,
};

beforeEach(() => {
  api.pedir.mockReset();
  api.pedir.mockResolvedValue(respuesta);
  api.goto.mockReset();
  api.url.current = new URL('http://localhost/solicitudes');
});

describe('the tray of solicitudes', () => {
  it('shows every one, and a filter goes to the address', async () => {
    render(Bandeja);
    const tabla = await screen.findByRole('table');
    expect(within(tabla).getByText('SOL-2026-0001')).toBeTruthy();
    expect(within(tabla).getByText('22/12/2026')).toBeTruthy();
    expect(within(tabla).getByText('Sin asignar')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Asignar SOL-2026-0001' })).toBeTruthy();

    await fireEvent.change(screen.getByLabelText('Estado'), { target: { value: 'pendiente' } });
    expect(api.goto.mock.calls[0]![0]).toBe('/solicitudes?estado=pendiente');
    await fireEvent.input(screen.getByLabelText('Proyecto'), { target: { value: 'bec' } });
    await waitFor(() =>
      expect(api.goto).toHaveBeenCalledWith('/solicitudes?proyecto=bec', expect.anything()),
    );
  });

  it('asks what the address says', async () => {
    api.url.current = new URL('http://localhost/solicitudes?programador=6&desde=2026-12-01&x=1');
    render(Bandeja);
    await screen.findByRole('table');
    expect(api.pedir).toHaveBeenCalledWith({ programador: 6, desde: '2026-12-01' }, 'bandeja');
    expect(screen.getByRole('button', { name: 'Quitar filtros' })).toBeTruthy();
  });

  it('«Sin asignar» asks the new ones and assigns one', async () => {
    api.asignar.mockReset();
    api.asignar.mockResolvedValue({ id: 1, version: 2 });
    render(Bandeja, { sinAsignar: true });
    await screen.findByRole('table');
    expect(api.pedir).toHaveBeenCalledWith({ estado: 'solicitado' }, 'bandeja');
    expect(screen.queryByLabelText('Estado')).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Asignar SOL-2026-0001' }));
    const dialogo = await screen.findByRole('dialog');
    await within(dialogo).findByRole('option', { name: 'Luis DBA · 1 asignada' });
    await fireEvent.click(within(dialogo).getByRole('button', { name: 'Asignar' }));
    expect(within(dialogo).getByText('Elige al encargado.')).toBeTruthy();
    expect(api.asignar).not.toHaveBeenCalled();

    await fireEvent.change(within(dialogo).getByLabelText(/Encargado/), { target: { value: '4' } });
    await fireEvent.click(within(dialogo).getByRole('button', { name: 'Asignar' }));
    await waitFor(() =>
      expect(api.asignar).toHaveBeenCalledWith(1, { version: 1, encargadoId: 4 }),
    );
    await waitFor(() => expect(api.pedir).toHaveBeenCalledTimes(2));
  });
});

describe('reassigning from the tray', () => {
  it('asks for the reason and does not offer who already attends it', async () => {
    api.asignar.mockReset();
    api.asignar.mockResolvedValue({ id: 1, version: 3 });
    api.pedir.mockResolvedValue({
      ...respuesta,
      filas: [
        {
          ...respuesta.filas[0]!,
          estado: 'en_curso',
          encargado: 'Luis DBA',
          encargadoId: 3,
          version: 2,
        },
      ],
    });
    render(Bandeja);
    await fireEvent.click(await screen.findByRole('button', { name: 'Reasignar SOL-2026-0001' }));
    const dialogo = await screen.findByRole('dialog');
    await within(dialogo).findByRole('option', { name: 'Rosa DBA · 0 asignadas' });
    expect(within(dialogo).queryByRole('option', { name: /Luis DBA/ })).toBeNull();
    await fireEvent.change(within(dialogo).getByLabelText(/Nuevo encargado/), {
      target: { value: '4' },
    });
    await fireEvent.click(within(dialogo).getByRole('button', { name: 'Reasignar' }));
    expect(within(dialogo).getByText('Escribe el motivo de la reasignación.')).toBeTruthy();
    await fireEvent.input(within(dialogo).getByLabelText(/Motivo/), {
      target: { value: 'Vacaciones' },
    });
    await fireEvent.click(within(dialogo).getByRole('button', { name: 'Reasignar' }));
    await waitFor(() =>
      expect(api.asignar).toHaveBeenCalledWith(1, {
        version: 2,
        encargadoId: 4,
        motivo: 'Vacaciones',
      }),
    );
  });
});
