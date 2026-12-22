// Editing my solicitud (HU-24): prefilled steps, what is sent, the locks and the version that changed.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EdicionSolicitud } from '@inventario/shared';
import { ApiError } from '#lib/api/client.ts';
import DialogHost from '#lib/components/feedback/DialogHost.svelte';
import { dialogs } from '#lib/feedback/dialogs.svelte.ts';
import Page from './+page.svelte';

const api = vi.hoisted(() => ({
  pedir: vi.fn(),
  guardar: vi.fn(),
  goto: vi.fn(),
  data: {} as { usuario?: { rol: string } },
}));
vi.mock('$app/state', () => ({
  page: {
    params: { id: '7' },
    get data() {
      return api.data;
    },
  },
}));
vi.mock('$app/navigation', () => ({ goto: api.goto, beforeNavigate: vi.fn() }));
vi.mock('#lib/solicitud-edicion.ts', async (original) => ({
  ...(await original<typeof import('#lib/solicitud-edicion.ts')>()),
  pedirEdicion: api.pedir,
  guardarEdicion: api.guardar,
}));

const solicitud: EdicionSolicitud = {
  id: 7,
  folio: 'SOL-2026-0007',
  version: 3,
  proyectoBloqueado: true,
  numOficio: 'OF-7',
  fechaOficio: null,
  dependencia: { id: null, nombre: 'Secretaría' },
  area: null,
  responsable: 'Ana',
  proyecto: { id: 4, nombre: 'Becas' },
  comentarios: null,
  tarjetas: [
    { id: 11, creada: true, tipo: 'aplicacion', nombre: 'Portal' },
    // A date that already passed: it is kept while it is not changed
    { id: 12, creada: false, tipo: 'api', nombre: 'API', fechaVencimiento: '2020-01-01' },
  ],
  catalogos: {
    tipoComponente: [],
    arquitectura: [],
    despliegue: [],
    criticidad: [],
    estiloApi: [],
  },
};

beforeEach(() => {
  for (const mock of [api.pedir, api.guardar, api.goto]) mock.mockReset();
  api.pedir.mockResolvedValue(solicitud);
});
afterEach(() => {
  while (dialogs.current) dialogs.settle();
});

const pulsar = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));

async function hastaGuardar() {
  render(DialogHost);
  render(Page);
  await pulsar('Siguiente');
  await pulsar('Continuar');
  await pulsar('Guardar cambios');
  await fireEvent.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Guardar' }),
  );
}

describe('editing my solicitud', () => {
  it('starts with what is saved and locks what was created', async () => {
    render(Page);
    await screen.findByRole('button', { name: 'Siguiente' });
    expect((screen.getByLabelText(/^Número de oficio/) as HTMLInputElement).value).toBe('OF-7');
    expect((screen.getByLabelText(/^Proyecto/) as HTMLInputElement).disabled).toBe(true);
    await pulsar('Siguiente');
    const [creada, otra] = screen.getAllByTestId('tarjeta');
    expect(within(creada!).queryByRole('button', { name: 'Quitar' })).toBeNull();
    expect(within(creada!).getByText(/Ya creado/)).toBeTruthy();
    expect(within(otra!).getByRole('button', { name: 'Quitar' })).toBeTruthy();
  });

  it('sends the version and every tarjeta, and goes back to the detail', async () => {
    api.guardar.mockResolvedValue({ id: 7, version: 4 });
    await hastaGuardar();
    await waitFor(() => expect(api.goto).toHaveBeenCalledWith('/solicitudes/7'));
    expect(api.guardar).toHaveBeenCalledWith(7, {
      version: 3,
      datosGenerales: {
        numOficio: 'OF-7',
        dependencia: { texto: 'Secretaría' },
        responsable: 'Ana',
        proyecto: { id: 4 },
      },
      tarjetas: [
        { id: 11, tipo: 'aplicacion', nombre: 'Portal' },
        { id: 12, tipo: 'api', nombre: 'API', fechaVencimiento: '2020-01-01' },
      ],
    });
  });

  it('says that it changed meanwhile and keeps what was captured', async () => {
    api.guardar.mockRejectedValue(
      new ApiError(409, 'version_desactualizada', 'La solicitud cambió, recarga.'),
    );
    await hastaGuardar();
    expect(await screen.findByText('La solicitud cambió, recarga.')).toBeTruthy();
    expect(api.goto).not.toHaveBeenCalled();
  });
});

describe('modifying as the department (HU-53)', () => {
  afterEach(() => {
    api.data = {};
  });

  it('is called «Modificar» and does not point to «Mis solicitudes»', async () => {
    api.data = { usuario: { rol: 'trabajador' } };
    api.pedir.mockResolvedValue(solicitud);
    render(Page);
    await screen.findByRole('heading', { name: 'Modificar solicitud SOL-2026-0007' });
    expect(screen.queryByRole('link', { name: 'Mis solicitudes' })).toBeNull();
  });
});
