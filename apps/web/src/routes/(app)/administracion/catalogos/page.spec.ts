// The screen of Catálogos (HU-05): the selector, the list of the open catalog and its actions. The API and the dialogs
// are fakes; what is checked is what the screen shows and asks for.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CATALOGOS, type CatalogoResumen, type CatalogoValor } from '@inventario/shared';
import { ApiError } from '#lib/api/client.ts';
import { agregar, desactivar, eliminar } from '#lib/catalogos-acciones.ts';
import { listarResumen, listarValores } from '#lib/catalogos.ts';
import Page from './+page.svelte';

const route = vi.hoisted(() => ({ url: new URL('http://localhost/administracion/catalogos') }));
vi.mock('$app/state', () => ({ page: route }));
vi.mock('#lib/catalogos.ts', () => ({ listarResumen: vi.fn(), listarValores: vi.fn() }));
vi.mock('#lib/catalogos-acciones.ts', () => ({
  agregar: vi.fn(async () => true),
  renombrar: vi.fn(async () => false),
  desactivar: vi.fn(async () => false),
  activar: vi.fn(async () => false),
  eliminar: vi.fn(async () => false),
}));

const resumen: CatalogoResumen[] = CATALOGOS.map((catalogo, i) => ({
  catalogo,
  etiqueta: catalogo,
  grupo: 'x',
  total: i + 1,
}));
const valor = (extra: Partial<CatalogoValor>): CatalogoValor => ({
  id: 1,
  nombre: 'CentOS 7.9',
  activo: true,
  enUso: 4,
  eliminable: false,
  ...extra,
});
const valores = [
  valor({}),
  valor({ id: 2, nombre: 'Fedora 38', enUso: 0, eliminable: true }),
  valor({ id: 3, nombre: 'Ubuntu 18.04', activo: false, enUso: 0, eliminable: true }),
];

function open(search = '') {
  route.url = new URL(`http://localhost/administracion/catalogos${search}`);
  return render(Page);
}

beforeEach(() => {
  vi.mocked(listarResumen).mockReset().mockResolvedValue(resumen);
  vi.mocked(listarValores).mockReset().mockResolvedValue(valores);
  vi.mocked(agregar).mockClear();
});
afterEach(() => vi.useRealTimers());

const row = (name: string) => screen.getByText(name).closest('[role="row"]') as HTMLElement;

describe('the selector', () => {
  it('shows the four groups with the 13 lists and how many values each has', async () => {
    open();
    const nav = await screen.findByRole('navigation', { name: 'Catálogos' });
    for (const group of ['Servicios y aplicaciones', 'Servidores', 'Red', 'Organización']) {
      expect(within(nav).getByText(group)).toBeTruthy();
    }
    expect(within(nav).getAllByRole('link')).toHaveLength(13);
    await waitFor(() =>
      expect(within(nav).getByRole('link', { name: /Sistema operativo\s*6/ })).toBeTruthy(),
    );
  });

  it('opens the first list, and marks the one of the address', async () => {
    open('?lista=sistema_operativo');
    await screen.findByRole('heading', { level: 1, name: 'Sistema operativo' });
    expect(listarValores).toHaveBeenCalledWith('sistema_operativo', { buscar: '', estado: '' });
    expect(
      screen.getByRole('link', { name: /Sistema operativo/ }).getAttribute('aria-current'),
    ).toBe('page');
  });

  it('a list that does not exist opens the first one', async () => {
    open('?lista=usuario');
    await screen.findByRole('heading', { level: 1, name: 'Tipo de componente' });
    expect(listarValores).toHaveBeenCalledWith('tipo_componente', { buscar: '', estado: '' });
  });
});

describe('the list', () => {
  it('shows the value, how many records use it, its state and its actions', async () => {
    open('?lista=sistema_operativo');
    await screen.findByText('CentOS 7.9');
    const inUse = row('CentOS 7.9');
    expect(within(inUse).getByText('4')).toBeTruthy();
    expect(within(inUse).getByText('Activo')).toBeTruthy();
    expect(within(inUse).getByRole('button', { name: 'Renombrar' })).toBeTruthy();
    expect(within(inUse).getByRole('button', { name: 'Desactivar' })).toBeTruthy();
    const inactive = row('Ubuntu 18.04');
    expect(within(inactive).getByText('Desactivado')).toBeTruthy();
    expect(within(inactive).getByRole('button', { name: 'Activar' })).toBeTruthy();
  });

  it('Eliminar is not available while the value is in use, and is when nobody uses it', async () => {
    open('?lista=sistema_operativo');
    await screen.findByText('CentOS 7.9');
    expect(
      (within(row('CentOS 7.9')).getByRole('button', { name: 'Eliminar' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (within(row('Fedora 38')).getByRole('button', { name: 'Eliminar' }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });

  it('the action asks the dialog with the list and the value, and reloads only if something changed', async () => {
    open('?lista=sistema_operativo');
    await screen.findByText('Fedora 38');
    vi.mocked(eliminar).mockResolvedValueOnce(true);
    const before = vi.mocked(listarValores).mock.calls.length;
    await fireEvent.click(within(row('Fedora 38')).getByRole('button', { name: 'Eliminar' }));
    expect(eliminar).toHaveBeenCalledWith('sistema_operativo', expect.objectContaining({ id: 2 }));
    await waitFor(() => expect(vi.mocked(listarValores).mock.calls.length).toBe(before + 1));

    await fireEvent.click(within(row('CentOS 7.9')).getByRole('button', { name: 'Desactivar' }));
    expect(desactivar).toHaveBeenCalledWith(
      'sistema_operativo',
      expect.objectContaining({ id: 1 }),
    );
    await Promise.resolve();
    expect(vi.mocked(listarValores).mock.calls.length).toBe(before + 1);
  });

  it('"Agregar valor" opens the dialog of the open list and reloads when a value was added', async () => {
    open('?lista=criticidad');
    await screen.findByText('CentOS 7.9');
    const before = vi.mocked(listarValores).mock.calls.length;
    await fireEvent.click(screen.getByRole('button', { name: 'Agregar valor' }));
    expect(agregar).toHaveBeenCalledWith('criticidad');
    await waitFor(() => expect(vi.mocked(listarValores).mock.calls.length).toBe(before + 1));
  });

  it('the areas are not added from here yet (their dependencia is chosen in HU-48), and show theirs', async () => {
    vi.mocked(listarValores).mockResolvedValue([
      valor({
        id: 5,
        nombre: 'Sistemas',
        dependenciaId: 2,
        dependenciaNombre: 'Secretaría de Salud',
      }),
    ]);
    open('?lista=area');
    await screen.findByText('Sistemas');
    expect(screen.queryByRole('button', { name: 'Agregar valor' })).toBeNull();
    expect(screen.getByText('· Secretaría de Salud')).toBeTruthy();
  });

  it('searches after the person stops typing, and can drop the filter', async () => {
    open('?lista=sistema_operativo');
    await screen.findByText('CentOS 7.9');
    vi.useFakeTimers();
    await fireEvent.input(screen.getByRole('searchbox', { name: 'Buscar' }), {
      target: { value: 'cent' },
    });
    expect(listarValores).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(300);
    expect(listarValores).toHaveBeenLastCalledWith('sistema_operativo', {
      buscar: 'cent',
      estado: '',
    });
    vi.useRealTimers();
    await fireEvent.click(await screen.findByRole('button', { name: 'Quitar filtros' }));
    await waitFor(() =>
      expect(listarValores).toHaveBeenLastCalledWith('sistema_operativo', {
        buscar: '',
        estado: '',
      }),
    );
  });

  it('filters by state', async () => {
    open('?lista=sistema_operativo');
    await screen.findByText('CentOS 7.9');
    await fireEvent.change(screen.getByRole('combobox', { name: 'Estado' }), {
      target: { value: 'inactivo' },
    });
    await waitFor(() =>
      expect(listarValores).toHaveBeenLastCalledWith('sistema_operativo', {
        buscar: '',
        estado: 'inactivo',
      }),
    );
  });

  it('says so when the list is empty, and when the filters find nothing', async () => {
    vi.mocked(listarValores).mockResolvedValue([]);
    open('?lista=sistema_operativo');
    expect(await screen.findByText('Todavía no hay valores en esta lista')).toBeTruthy();
    await fireEvent.input(screen.getByRole('searchbox', { name: 'Buscar' }), {
      target: { value: 'zzz' },
    });
    expect(await screen.findByText('No encontramos valores con esos filtros')).toBeTruthy();
  });

  it('shows the message of the API when the list cannot be loaded', async () => {
    vi.mocked(listarValores).mockRejectedValue(
      new ApiError(403, 'forbidden', 'No tienes permiso para realizar esta acción.'),
    );
    open();
    expect(await screen.findByText('No tienes permiso para realizar esta acción.')).toBeTruthy();
  });

  it('still works without the numbers of the selector', async () => {
    vi.mocked(listarResumen).mockRejectedValue(new Error('down'));
    open();
    expect(await screen.findByText('CentOS 7.9')).toBeTruthy();
  });
});
