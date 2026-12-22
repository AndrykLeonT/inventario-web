// The detail of a record of the inventory (HU-17): what the screen asks of the API for each address, what it shows
// while it waits and when something goes wrong, and that changing tab does not ask again. The API is a fake.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DetalleRespuesta } from '@inventario/shared';
import { ApiError } from '#lib/api/client.ts';
import DialogHost from '#lib/components/feedback/DialogHost.svelte';
import { flujoEliminar, flujoRestaurar } from '#lib/eliminacion.ts';
import { cambiarEstado } from '#lib/estado.ts';
import { dialogs } from '#lib/feedback/dialogs.svelte.ts';
import { toast } from '#lib/feedback/toast.svelte.ts';
import { pedirDetalle } from '#lib/detalle.ts';
import { pedirHistorial, type HistorialRespuesta } from '#lib/historial.ts';
import { route } from '#lib/testing/route.svelte.ts';
import { params } from '../../../../../params.ts';
import Page from './+page.svelte';

const navegar = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ goto: navegar }));
vi.mock('$app/state', async () => ({
  page: (await import('#lib/testing/route.svelte.ts')).route,
}));
vi.mock('#lib/historial.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/historial.ts')>()),
  pedirHistorial: vi.fn(),
}));
vi.mock('#lib/estado.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/estado.ts')>()),
  cambiarEstado: vi.fn(),
}));
vi.mock('#lib/eliminacion.ts', () => ({ flujoEliminar: vi.fn(), flujoRestaurar: vi.fn() }));
vi.mock('#lib/detalle.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/detalle.ts')>()),
  pedirDetalle: vi.fn(),
}));

const ip = (extra: Partial<DetalleRespuesta> = {}): DetalleRespuesta => ({
  entidad: 'ip',
  id: 12,
  titulo: '10.88.1.9',
  estado: 'activo',
  eliminado: false,
  pendientes: [],
  datos: {
    direccion: '10.88.1.9',
    nombre: 'Base de datos',
    vlan: 'Servidores',
    tipo_asignacion: 'Servidor virtual',
    asignada_a: 'vm-db-01',
    fecha_vencimiento: null,
  },
  relaciones: {
    vlan: {
      total: 1,
      registros: [{ entidad: 'vlan', id: 3, nombre: 'Servidores', eliminado: false }],
    },
    equipo: {
      total: 1,
      registros: [{ entidad: 'servidor_virtual', id: 8, nombre: 'vm-db-01', eliminado: false }],
    },
  },
  notas: 'Reservada para la base de datos',
  creadoEn: '2026-10-12T16:14:00.000Z',
  creadoPor: 'Marta Ríos',
  actualizadoEn: '2026-10-28T23:42:00.000Z',
  actualizadoPor: 'Luis Mendoza',
  eliminadoEn: null,
  eliminadoPor: null,
  ...extra,
});

function open(seccion: string, id: string, search = '') {
  route.url = new URL(`http://localhost/inventario/${seccion}/${id}${search}`);
  route.params = { seccion, id };
  return render(Page);
}

const guardado = (n: number): HistorialRespuesta['cambios'][number] => ({
  cambioId: `c${n}`,
  accion: 'editar',
  fecha: '2026-10-12T16:14:00.000Z',
  usuario: 'Marta Ríos',
  nota: null,
  campos: [{ campo: 'nombre', anterior: `antes ${n}`, nuevo: `después ${n}` }],
});
const pagina = (
  numero: number,
  desde: number,
  cuantos: number,
  total: number,
): HistorialRespuesta => ({
  cambios: Array.from({ length: cuantos }, (_, i) => guardado(desde + i)),
  pagina: numero,
  total,
  hayMas: numero * 25 < total,
});

beforeEach(() => {
  vi.mocked(pedirDetalle).mockReset().mockResolvedValue(ip());
  vi.mocked(pedirHistorial)
    .mockReset()
    .mockResolvedValue(pagina(1, 1, 2, 2));
});

afterEach(() => {
  while (dialogs.current) dialogs.settle();
  toast.clear();
});

describe('activate and inactivate (HU-45)', () => {
  const dialog = (name: RegExp) => screen.findByRole('dialog', { name });
  /** The button of the screen (in «Acciones»), not the one of the dialog. */
  const accion = async (name: string) =>
    fireEvent.click(
      within(await screen.findByRole('group', { name: 'Acciones' })).getByRole('button', { name }),
    );
  /** The button of the dialog that is open. */
  const confirmar = async (name: string) =>
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name }));
  const abrir = async (search = '') => {
    render(DialogHost);
    open('ip', '12', search);
    await screen.findByRole('tablist');
  };

  beforeEach(() => {
    vi.mocked(cambiarEstado).mockReset().mockResolvedValue({ id: 12, estado: 'inactivo' });
  });

  it('asks for confirmation, inactivates, says so and shows the new state without asking again', async () => {
    await abrir();
    vi.mocked(pedirDetalle).mockResolvedValue(ip({ estado: 'inactivo' }));
    await accion('Inactivar');
    await dialog(/¿Inactivar ip «10\.88\.1\.9»\?/);
    await confirmar('Inactivar');
    await waitFor(() => expect(cambiarEstado).toHaveBeenCalledWith('ip', 12, false));
    await waitFor(() => expect(screen.getByTestId('estado').textContent!.trim()).toBe('Inactivo'));
    expect(toast.items.map((t) => t.message)).toContain('Registro inactivado');
    expect(screen.getByRole('button', { name: 'Activar' })).toBeTruthy();
    // The record is read again, but the screen is not cleared in the meantime
    expect(pedirDetalle).toHaveBeenCalledTimes(2);
  });

  it('an inactive record is activated', async () => {
    vi.mocked(pedirDetalle).mockResolvedValue(ip({ estado: 'inactivo' }));
    vi.mocked(cambiarEstado).mockResolvedValue({ id: 12, estado: 'activo' });
    await abrir();
    vi.mocked(pedirDetalle).mockResolvedValue(ip());
    await accion('Activar');
    await dialog(/¿Activar ip/);
    await confirmar('Activar');
    await waitFor(() => expect(cambiarEstado).toHaveBeenCalledWith('ip', 12, true));
    await waitFor(() => expect(screen.getByTestId('estado').textContent!.trim()).toBe('Activo'));
    expect(toast.items.map((t) => t.message)).toContain('Registro activado');
  });

  it('«Cancelar» changes nothing', async () => {
    await abrir();
    await accion('Inactivar');
    await dialog(/¿Inactivar/);
    await confirmar('Cancelar');
    await waitFor(() => expect(dialogs.current).toBeUndefined());
    expect(cambiarEstado).not.toHaveBeenCalled();
    expect(pedirDetalle).toHaveBeenCalledTimes(1);
  });

  it('if the API refuses, it shows its message and reads the record again so the screen tells the truth', async () => {
    vi.mocked(cambiarEstado).mockRejectedValue(
      new ApiError(409, 'estado_sin_cambio', 'El registro ya está inactivo.'),
    );
    await abrir();
    vi.mocked(pedirDetalle).mockResolvedValue(ip({ estado: 'inactivo' }));
    await accion('Inactivar');
    await dialog(/¿Inactivar/);
    await confirmar('Inactivar');
    await waitFor(() =>
      expect(toast.items.map((t) => t.message)).toContain('El registro ya está inactivo.'),
    );
    await waitFor(() => expect(screen.getByTestId('estado').textContent!.trim()).toBe('Inactivo'));
  });

  it('the history that was on screen is asked again, so it shows the change', async () => {
    await abrir('?pestana=historial');
    await waitFor(() => expect(pedirHistorial).toHaveBeenCalledTimes(1));
    await accion('Inactivar');
    await dialog(/¿Inactivar/);
    await confirmar('Inactivar');
    await waitFor(() => expect(pedirHistorial).toHaveBeenCalledTimes(2));
  });
});

describe('Editar (HU-49)', () => {
  it('is on for the types that can be edited and takes to the form of the record', async () => {
    open('ip', '12');
    await fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    expect(navegar).toHaveBeenCalledWith('/inventario/ip/12/editar');
  });

  it.each([
    ['redes', 'red'],
    ['vlans', 'vlan'],
    ['hosts-fisicos', 'host_fisico'],
    ['servidores-virtuales', 'servidor_virtual'],
    ['proyectos', 'proyecto'],
    ['aplicaciones', 'aplicacion'],
    ['apis', 'api'],
    ['bases-de-datos', 'base_datos'],
  ])('/%s: the button of the %s is on and goes to its form', async (seccion, entidad) => {
    vi.mocked(pedirDetalle).mockResolvedValue(
      ip({ entidad, titulo: 'X', datos: { nombre: 'X' }, relaciones: {} } as never),
    );
    open(seccion, '4');
    const boton = (await screen.findByRole('button', { name: 'Editar' })) as HTMLButtonElement;
    expect(boton.disabled).toBe(false);
    await fireEvent.click(boton);
    expect(navegar).toHaveBeenCalledWith(`/inventario/${seccion}/4/editar`);
  });
});

describe('the address', () => {
  it.each([
    ['redes', 'red'],
    ['vlans', 'vlan'],
    ['ip', 'ip'],
    ['hosts-fisicos', 'host_fisico'],
    ['servidores-virtuales', 'servidor_virtual'],
  ])('/inventario/%s/7 asks for the %s with the id of the address', async (seccion, entidad) => {
    open(seccion, '7');
    await screen.findByRole('tablist');
    expect(pedirDetalle).toHaveBeenCalledWith(entidad, 7);
    expect(pedirDetalle).toHaveBeenCalledTimes(1);
  });

  it('only a whole positive number is an id: the router answers 404 for anything else', () => {
    const esId = (param: string) =>
      !('issues' in (params.entero['~standard'].validate(param) as object));
    for (const bueno of ['1', '12', '2147483647']) expect(esId(bueno), bueno).toBe(true);
    for (const malo of ['0', '-1', 'abc', '1.5', '01', '1e3', '', '99999999999', ' 1']) {
      expect(esId(malo), malo).toBe(false);
    }
  });
});

describe('what it shows', () => {
  it('while it waits, says it is loading', () => {
    vi.mocked(pedirDetalle).mockReturnValue(new Promise(() => {}));
    open('ip', '12');
    expect(screen.getByRole('status').textContent).toContain('Cargando');
  });

  it('the record: its name, state, fields and notes', async () => {
    open('ip', '12');
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('10.88.1.9');
    expect(screen.getByTestId('estado').textContent!.trim()).toBe('Activo');
    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByText('Base de datos')).toBeTruthy();
    expect(within(panel).getByText('Marta Ríos · 12/10/2026 09:14')).toBeTruthy();
    expect(within(panel).getByText('Luis Mendoza · 28/10/2026 16:42')).toBeTruthy();
    expect(within(panel).getByText('Reservada para la base de datos')).toBeTruthy();
    expect(document.title).toBe('10.88.1.9 · IP · Inventario de servicios y solicitudes');
  });

  it('the way back leads to its listing', async () => {
    open('hosts-fisicos', '2');
    vi.mocked(pedirDetalle).mockResolvedValue(
      ip({ entidad: 'host_fisico', titulo: 'Host', datos: { nombre: 'Host' }, relaciones: {} }),
    );
    await screen.findByRole('tablist');
    await waitFor(() =>
      expect(
        within(screen.getByRole('navigation', { name: 'Ruta' }))
          .getByRole('link', { name: 'Hosts físicos' })
          .getAttribute('href'),
      ).toBe('/inventario/hosts-fisicos'),
    );
  });

  it('an eliminated record says who eliminated it and when', async () => {
    vi.mocked(pedirDetalle).mockResolvedValue(
      ip({ eliminado: true, eliminadoEn: '2026-11-02T17:00:00.000Z', eliminadoPor: 'Marta Ríos' }),
    );
    open('ip', '12');
    await screen.findByRole('tablist');
    expect(screen.getByTestId('estado').textContent!.trim()).toBe('Eliminado');
    expect(screen.getByRole('status').textContent).toContain(
      'Eliminado por Marta Ríos · 02/11/2026 10:00',
    );
  });
});

describe('the tab is in the address', () => {
  it('opens the one that the address says', async () => {
    open('ip', '12', '?pestana=relaciones');
    await screen.findByRole('tablist');
    expect(screen.getByRole('tab', { name: 'Relaciones' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    expect(
      within(screen.getByRole('tabpanel'))
        .getByRole('link', { name: /vm-db-01/ })
        .getAttribute('href'),
    ).toBe('/inventario/servidores-virtuales/8');
  });

  it('the tabs are links to the same record with another tab', async () => {
    open('ip', '12');
    await screen.findByRole('tablist');
    expect(screen.getByRole('tab', { name: 'Relaciones' }).getAttribute('href')).toBe(
      '/inventario/ip/12?pestana=relaciones',
    );
    expect(screen.getByRole('tab', { name: 'Datos' }).getAttribute('href')).toBe(
      '/inventario/ip/12',
    );
  });

  it('changing tab does not ask for the record again', async () => {
    open('ip', '12');
    await screen.findByRole('tablist');
    route.url = new URL('http://localhost/inventario/ip/12?pestana=relaciones');
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Relaciones' }).getAttribute('aria-selected')).toBe(
        'true',
      ),
    );
    route.url = new URL('http://localhost/inventario/ip/12?pestana=historial');
    await screen.findByRole('region', { name: 'Historial de cambios' });
    expect(pedirDetalle).toHaveBeenCalledTimes(1);
  });

  it('going to another record asks for it, and the answer of the old one does not overwrite it', async () => {
    let soltar!: (d: DetalleRespuesta) => void;
    vi.mocked(pedirDetalle)
      .mockReturnValueOnce(new Promise((resolve) => (soltar = resolve)))
      .mockResolvedValueOnce(ip({ id: 13, titulo: '10.88.1.10' }));
    open('ip', '12');
    route.url = new URL('http://localhost/inventario/ip/13');
    route.params = { seccion: 'ip', id: '13' };
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('10.88.1.10');
    soltar(ip({ id: 12, titulo: '10.88.1.9' }));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('10.88.1.10');
    expect(pedirDetalle).toHaveBeenCalledTimes(2);
  });
});

describe('when something goes wrong', () => {
  it('a record that does not exist is «No encontramos ese registro», with the way back', async () => {
    vi.mocked(pedirDetalle).mockRejectedValue(
      new ApiError(404, 'not_found', 'No se encontró ese registro.'),
    );
    open('vlans', '999');
    expect(await screen.findByText('No encontramos ese registro')).toBeTruthy();
    const volver = screen.getByRole('link', { name: 'Volver a VLANs' });
    expect(volver.getAttribute('href')).toBe('/inventario/vlans');
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(document.title).toBe('VLANs · Inventario de servicios y solicitudes');
  });

  it('another failure says it and offers to try again', async () => {
    vi.mocked(pedirDetalle)
      .mockRejectedValueOnce(new ApiError(503, 'unavailable', 'El servicio no está disponible.'))
      .mockResolvedValueOnce(ip());
    open('ip', '12');
    expect((await screen.findByRole('alert')).textContent).toBe('El servicio no está disponible.');
    await fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('10.88.1.9');
    expect(pedirDetalle).toHaveBeenCalledTimes(2);
  });

  it('a failure that is not from the API says something generic, not the text of the error', async () => {
    vi.mocked(pedirDetalle).mockRejectedValue(new Error('TypeError: x is undefined'));
    open('ip', '12');
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo cargar el registro.');
  });
});

describe('the state and what is missing (HU-18)', () => {
  it('a record that is complete has no notice, and its mark is a full circle', async () => {
    open('ip', '12');
    await screen.findByRole('tablist');
    expect(screen.queryByText('Este registro tiene campos pendientes')).toBeNull();
    expect(
      screen.getByTestId('estado').querySelector('[data-marca]')?.getAttribute('data-marca'),
    ).toBe('lleno');
  });

  it('a record that is missing fields lists them with the labels of «Datos»', async () => {
    vi.mocked(pedirDetalle).mockResolvedValue(ip({ pendientes: ['nombre', 'asignada_a'] }));
    open('ip', '12');
    const aviso = (await screen.findByText('Este registro tiene campos pendientes')).closest(
      '[role=status]',
    )!;
    expect(
      within(aviso as HTMLElement)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Nombre', 'Asignada a']);
  });

  it('the notice stays on the other tabs', async () => {
    vi.mocked(pedirDetalle).mockResolvedValue(ip({ pendientes: ['nombre'] }));
    open('ip', '12', '?pestana=relaciones');
    expect(await screen.findByText('Este registro tiene campos pendientes')).toBeTruthy();
  });

  it('an inactive record has a hollow circle; an eliminated one has none', async () => {
    vi.mocked(pedirDetalle).mockResolvedValue(ip({ estado: 'inactivo' }));
    const inactivo = open('ip', '12');
    await screen.findByRole('tablist');
    expect(
      screen.getByTestId('estado').querySelector('[data-marca]')?.getAttribute('data-marca'),
    ).toBe('hueco');
    inactivo.unmount();
    vi.mocked(pedirDetalle).mockResolvedValue(
      ip({ eliminado: true, eliminadoEn: '2026-11-02T17:00:00.000Z', eliminadoPor: 'Marta Ríos' }),
    );
    open('ip', '12');
    await screen.findByRole('tablist');
    expect(screen.getByTestId('estado').querySelector('[data-marca]')).toBeNull();
  });
});

describe('the history (HU-19)', () => {
  it('is not asked for until its tab is opened', async () => {
    open('ip', '12');
    await screen.findByRole('tablist');
    expect(pedirHistorial).not.toHaveBeenCalled();
  });

  it('opening its tab asks for the first page of that record and draws it', async () => {
    open('servidores-virtuales', '7', '?pestana=historial');
    expect(await screen.findAllByTestId('cambio')).toHaveLength(2);
    expect(pedirHistorial).toHaveBeenCalledWith('servidor_virtual', 7, 1);
    expect(pedirHistorial).toHaveBeenCalledTimes(1);
  });

  it('leaving the tab and coming back does not ask again', async () => {
    open('ip', '12', '?pestana=historial');
    await screen.findAllByTestId('cambio');
    route.url = new URL('http://localhost/inventario/ip/12');
    await screen.findByRole('heading', { name: 'Notas' });
    route.url = new URL('http://localhost/inventario/ip/12?pestana=historial');
    await screen.findAllByTestId('cambio');
    expect(pedirHistorial).toHaveBeenCalledTimes(1);
  });

  it('«Ver más» adds the next page after the first, with no save twice', async () => {
    vi.mocked(pedirHistorial)
      .mockResolvedValueOnce(pagina(1, 1, 25, 27))
      .mockResolvedValueOnce(pagina(2, 25, 3, 27));
    open('ip', '12', '?pestana=historial');
    await screen.findByRole('button', { name: 'Ver más (2)' });
    await fireEvent.click(screen.getByRole('button', { name: 'Ver más (2)' }));
    await waitFor(() => expect(screen.getAllByTestId('cambio')).toHaveLength(27));
    expect(pedirHistorial).toHaveBeenLastCalledWith('ip', 12, 2);
    expect(screen.queryByRole('button', { name: /Ver más/ })).toBeNull();
  });

  it('a page that fails keeps what is on screen and can be tried again', async () => {
    vi.mocked(pedirHistorial)
      .mockResolvedValueOnce(pagina(1, 1, 25, 30))
      .mockRejectedValueOnce(
        new ApiError(500, 'internal_error', 'No se pudo completar la operación.'),
      )
      .mockResolvedValueOnce(pagina(2, 26, 5, 30));
    open('ip', '12', '?pestana=historial');
    await fireEvent.click(await screen.findByRole('button', { name: 'Ver más (5)' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'No se pudo completar la operación.',
    );
    expect(screen.getAllByTestId('cambio')).toHaveLength(25);
    await fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(screen.getAllByTestId('cambio')).toHaveLength(30));
    expect(pedirHistorial).toHaveBeenLastCalledWith('ip', 12, 2);
  });

  it('if the first page fails, it says so and «Reintentar» asks for the first page again', async () => {
    vi.mocked(pedirHistorial)
      .mockRejectedValueOnce(
        new ApiError(500, 'internal_error', 'No se pudo completar la operación.'),
      )
      .mockResolvedValueOnce(pagina(1, 1, 2, 2));
    open('ip', '12', '?pestana=historial');
    await fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
    expect(await screen.findAllByTestId('cambio')).toHaveLength(2);
    expect(pedirHistorial).toHaveBeenLastCalledWith('ip', 12, 1);
  });

  it('going to another record asks for its history, not the old one', async () => {
    open('ip', '12', '?pestana=historial');
    await screen.findAllByTestId('cambio');
    vi.mocked(pedirDetalle).mockResolvedValue(ip({ id: 13, titulo: '10.88.1.10' }));
    vi.mocked(pedirHistorial).mockResolvedValue(pagina(1, 50, 1, 1));
    route.url = new URL('http://localhost/inventario/ip/13?pestana=historial');
    route.params = { seccion: 'ip', id: '13' };
    await waitFor(() => expect(screen.getByText('después 50')).toBeTruthy());
    expect(screen.queryByText('después 1')).toBeNull();
    expect(pedirHistorial).toHaveBeenLastCalledWith('ip', 13, 1);
  });
});

describe('delete and restore (HU-15)', () => {
  const boton = async (name: string) =>
    within(await screen.findByRole('group', { name: 'Acciones' })).getByRole('button', { name });

  beforeEach(() => {
    vi.mocked(flujoEliminar).mockReset().mockResolvedValue(true);
    vi.mocked(flujoRestaurar).mockReset().mockResolvedValue(true);
  });

  it('«Eliminar» runs its flow and reads the record again', async () => {
    open('ip', '12');
    const eliminar = await boton('Eliminar');
    vi.mocked(pedirDetalle).mockResolvedValue(
      ip({ eliminado: true, eliminadoEn: '2026-10-30T10:00:00.000Z', eliminadoPor: 'Marta Ríos' }),
    );
    await fireEvent.click(eliminar);
    expect(flujoEliminar).toHaveBeenCalledWith('ip', 12, '10.88.1.9');
    expect(await boton('Restaurar')).toBeTruthy();
  });

  it('a deleted record offers «Restaurar», which runs its flow', async () => {
    vi.mocked(pedirDetalle).mockResolvedValue(ip({ eliminado: true }));
    open('ip', '12');
    await fireEvent.click(await boton('Restaurar'));
    expect(flujoRestaurar).toHaveBeenCalledWith('ip', 12, '10.88.1.9');
    await waitFor(() => expect(pedirDetalle).toHaveBeenCalledTimes(2));
  });

  it('if nothing changed, the record is not asked again', async () => {
    vi.mocked(flujoEliminar).mockResolvedValue(false);
    open('ip', '12');
    await fireEvent.click(await boton('Eliminar'));
    await waitFor(() => expect(flujoEliminar).toHaveBeenCalled());
    expect(pedirDetalle).toHaveBeenCalledTimes(1);
  });
});
