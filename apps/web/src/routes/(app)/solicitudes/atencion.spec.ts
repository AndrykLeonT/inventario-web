// My assignments (HU-28) and the detail of who attends (HU-54).
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SolicitudAsignada, SolicitudAtencion } from '@inventario/shared';
import { ApiError } from '#lib/api/client.ts';
import Detalle from '#lib/components/solicitud/DetalleAtencion.svelte';
import Mias from '#lib/components/solicitud/MisAsignaciones.svelte';

const api = vi.hoisted(() => ({
  asignadas: vi.fn(),
  atencion: vi.fn(),
  estado: vi.fn(),
  notas: vi.fn(),
  confirm: vi.fn(),
  blocked: vi.fn(),
  cancelar: vi.fn(),
}));
vi.mock('#lib/solicitud-cancelacion.ts', () => ({ cancelarSolicitud: api.cancelar }));
vi.mock('#lib/solicitud-estado.ts', async (original) => ({
  ...(await original<typeof import('#lib/solicitud-estado.ts')>()),
  cambiarEstado: api.estado,
  guardarNotas: api.notas,
}));
vi.mock('#lib/feedback/dialogs.svelte.ts', () => ({
  dialogs: { confirm: api.confirm, showBlocked: api.blocked },
}));
vi.mock('#lib/solicitud-atencion.ts', () => ({
  pedirAsignadas: api.asignadas,
  pedirAtencion: api.atencion,
}));

const fila: SolicitudAsignada = {
  id: 1,
  folio: 'SOL-2026-0001',
  proyecto: 'Becas',
  programador: 'Ana',
  numOficio: 'OF-1',
  estado: 'asignado',
  fechaAsignacion: '2026-12-22',
  horaAsignacion: '09:20',
  fechaInicio: null,
  motivo: null,
};

const detalle: SolicitudAtencion = {
  id: 1,
  folio: 'SOL-2026-0001',
  version: 2,
  estado: 'asignado',
  programador: 'Ana',
  encargado: 'Luis DBA',
  encargadoId: 3,
  numOficio: 'OF-1',
  fechaOficio: null,
  dependencia: 'Finanzas',
  area: null,
  responsable: 'Rosa',
  comentarios: null,
  notas: 'Pedir la VLAN',
  proyecto: { nombre: 'Becas', nuevo: true, id: null },
  fecha: '2026-12-21',
  fechaAsignacion: '2026-12-22',
  fechaInicio: null,
  cerradaEl: null,
  aviso: null,
  editadaDespuesDeAsignar: true,
  encargadoInactivo: false,
  soloLectura: false,
  faltantes: [],
  elementos: [
    {
      id: 1,
      tipo: 'base_datos',
      nombre: 'bd_becas',
      fechaVencimiento: null,
      datos: [{ etiqueta: 'Motor', valor: 'PostgreSQL' }],
      servicioId: 9,
    },
  ],
  historial: [
    {
      id: 1,
      fecha: '2026-12-22T17:00:00.000Z',
      usuario: 'Marta',
      evento: 'asignada',
      estadoAnterior: 'solicitado',
      estadoNuevo: 'asignado',
      detalle: 'Encargado: Luis DBA',
    },
  ],
};

beforeEach(() => {
  api.asignadas.mockReset();
  api.atencion.mockReset();
  api.asignadas.mockResolvedValue([
    fila,
    { ...fila, id: 2, folio: 'SOL-2026-0002', estado: 'pendiente', motivo: 'Falta la VLAN' },
  ]);
  api.atencion.mockResolvedValue(detalle);
});

describe('my assignments', () => {
  it('lists the open ones, filters by state and links the folio', async () => {
    render(Mias, { vista: 'asignadas' });
    const enlace = await screen.findByRole('link', { name: 'SOL-2026-0001' });
    expect(enlace.getAttribute('href')).toBe('/solicitudes/1');
    await fireEvent.change(screen.getByLabelText('Estado'), { target: { value: 'pendiente' } });
    expect(screen.queryByRole('link', { name: 'SOL-2026-0001' })).toBeNull();
    expect(screen.getByRole('link', { name: 'SOL-2026-0002' })).toBeTruthy();
  });

  it('has a tab for the ones in course and another for the pending ones, with the reason', async () => {
    render(Mias, { vista: 'curso' });
    await screen.findByRole('tab', { name: 'En curso (0)' });
    expect(screen.getByText('No tienes solicitudes en curso')).toBeTruthy();
    await fireEvent.click(screen.getByRole('tab', { name: 'Pendientes (1)' }));
    expect(within(screen.getByRole('table')).getByText('Falta la VLAN')).toBeTruthy();
  });
});

describe('the detail of who attends', () => {
  it('shows the data, the elements, the Notas, the label and the history', async () => {
    render(Detalle, { id: 1, rol: 'trabajador' });
    await screen.findByRole('heading', { name: 'SOL-2026-0001' });
    expect(screen.getByText('Editada después de asignar')).toBeTruthy();
    expect(screen.getByText('Motor: PostgreSQL')).toBeTruthy();
    expect((screen.getByRole('textbox', { name: 'Notas' }) as HTMLTextAreaElement).value).toBe(
      'Pedir la VLAN',
    );
    expect(screen.getByRole('link', { name: 'Creado' }).getAttribute('href')).toBe(
      '/inventario/bases-de-datos/9',
    );
    expect(screen.queryByRole('button', { name: 'Reasignar' })).toBeNull();
    await fireEvent.click(screen.getByRole('tab', { name: 'Historial' }));
    expect(screen.getByText('Encargado: Luis DBA')).toBeTruthy();
  });

  it('offers «Reasignar» to the administrador', async () => {
    render(Detalle, { id: 1, rol: 'administrador' });
    expect(await screen.findByRole('button', { name: 'Reasignar' })).toBeTruthy();
  });
});

describe('state and Notas', () => {
  it('starts it after confirming', async () => {
    api.estado.mockReset();
    api.estado.mockResolvedValue({ id: 1, version: 3 });
    api.confirm.mockReset();
    api.confirm.mockResolvedValue({ confirmed: true });
    render(Detalle, { id: 1, rol: 'trabajador' });
    await fireEvent.click(await screen.findByRole('button', { name: 'Iniciar solicitud' }));
    await waitFor(() =>
      expect(api.estado).toHaveBeenCalledWith(1, { version: 2, accion: 'iniciar' }),
    );
  });

  it('saves the Notas and keeps what was written when someone else saved first', async () => {
    api.notas.mockReset();
    api.notas.mockRejectedValue(
      new ApiError(409, 'version_desactualizada', 'La solicitud cambió, recarga.'),
    );
    render(Detalle, { id: 1, rol: 'trabajador' });
    const caja = (await screen.findByRole('textbox', { name: 'Notas' })) as HTMLTextAreaElement;
    await fireEvent.input(caja, { target: { value: 'Mi nota' } });
    api.atencion.mockResolvedValue({ ...detalle, version: 5, notas: 'De otra persona' });
    await fireEvent.click(screen.getByRole('button', { name: 'Guardar notas' }));
    expect(await screen.findByText(/De otra persona/)).toBeTruthy();
    expect((screen.getByRole('textbox', { name: 'Notas' }) as HTMLTextAreaElement).value).toBe(
      'Mi nota',
    );
  });
});

describe('finishing and reopening', () => {
  beforeEach(() => {
    api.estado.mockReset();
    api.blocked.mockReset();
    api.confirm.mockReset();
    api.estado.mockResolvedValue({ id: 1, version: 3 });
  });

  it('does not let it be finished while something is missing, and lists it', async () => {
    api.atencion.mockResolvedValue({
      ...detalle,
      estado: 'en_curso',
      faltantes: ['«bd_becas»: sin crear'],
    });
    render(Detalle, { id: 1, rol: 'trabajador' });
    await fireEvent.click(await screen.findByRole('button', { name: 'Finalizar' }));
    expect(api.blocked).toHaveBeenCalledWith({
      title: 'Faltan elementos para finalizar',
      items: [{ label: '«bd_becas»: sin crear' }],
    });
    expect(api.estado).not.toHaveBeenCalled();
  });

  it('reopens a finished one with its reason', async () => {
    api.atencion.mockResolvedValue({ ...detalle, estado: 'finalizado' });
    api.confirm.mockResolvedValue({ confirmed: true, reason: 'Faltó algo' });
    render(Detalle, { id: 1, rol: 'trabajador' });
    await fireEvent.click(await screen.findByRole('button', { name: 'Reabrir' }));
    await waitFor(() =>
      expect(api.estado).toHaveBeenCalledWith(1, {
        version: 2,
        accion: 'reabrir',
        motivo: 'Faltó algo',
      }),
    );
  });
});

describe('cancelling by the department', () => {
  it('asks only for the reason', async () => {
    api.cancelar.mockReset();
    api.cancelar.mockResolvedValue({ id: 1, version: 3 });
    api.confirm.mockReset();
    api.confirm.mockResolvedValue({ confirmed: true, reason: 'Ya no procede' });
    api.atencion.mockResolvedValue(detalle);
    render(Detalle, { id: 1, rol: 'trabajador' });
    await fireEvent.click(await screen.findByRole('button', { name: 'Cancelar solicitud' }));
    await waitFor(() => expect(api.cancelar).toHaveBeenCalledWith(1, 2, 'Ya no procede'));
    expect(api.confirm.mock.calls[0]![0]).toMatchObject({ reason: 'required' });
  });
});

describe('someone else’s, from what was created for it', () => {
  it('has no actions, no Notas and no history', async () => {
    api.atencion.mockResolvedValue({ ...detalle, soloLectura: true, notas: null, historial: [] });
    render(Detalle, { id: 1, rol: 'trabajador' });
    await screen.findByRole('heading', { name: 'SOL-2026-0001' });
    expect(screen.queryByRole('button', { name: 'Cancelar solicitud' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Iniciar solicitud' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Modificar' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Notas' })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Historial' })).toBeNull();
  });
});
