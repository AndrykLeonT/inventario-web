// The alta of a red and a VLAN (HU-07): what the screen shows for each address, what it does when the form saves and
// what it says for a kind that has no alta yet. The API is a fake; the form has its own tests.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '#lib/api/client.ts';
import { crearRegistro } from '#lib/alta.ts';
import { toast } from '#lib/feedback/toast.svelte.ts';
import { route } from '#lib/testing/route.svelte.ts';
import Page from './+page.svelte';

const navegar = vi.hoisted(() => vi.fn());
vi.mock('$app/state', async () => ({
  page: (await import('#lib/testing/route.svelte.ts')).route,
}));
vi.mock('$app/navigation', () => ({ goto: navegar }));
vi.mock('#lib/alta.ts', () => ({ crearRegistro: vi.fn() }));
// The suggestions and the detail of the red are not what is tested here
vi.mock('#lib/sugerencias.ts', () => ({
  pedirSugerencias: vi.fn().mockResolvedValue([]),
  pedirParecido: vi.fn().mockResolvedValue({ exacto: null, similares: [] }),
}));

function open(seccion: string) {
  route.url = new URL(`http://localhost/inventario/${seccion}/nueva`);
  route.params = { seccion };
  return render(Page);
}

async function llenarRed() {
  await fireEvent.input(screen.getByLabelText(/^Nombre/), { target: { value: 'Red núcleo' } });
  await fireEvent.input(screen.getByLabelText(/^Forti/), { target: { value: 'Forti núcleo' } });
  await fireEvent.click(screen.getByRole('button', { name: 'Crear red' }));
}

beforeEach(() => {
  navegar.mockReset();
  vi.mocked(crearRegistro).mockReset().mockResolvedValue({ id: 41 });
  vi.spyOn(toast, 'success').mockClear();
});

describe('the screen', () => {
  it('«Nueva red» has its way back, its title and the form of a red', () => {
    open('redes');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Nueva red');
    expect(screen.getByRole('link', { name: 'Redes' }).getAttribute('href')).toBe(
      '/inventario/redes',
    );
    expect(screen.getByRole('button', { name: 'Crear red' })).toBeTruthy();
  });

  it('«Nueva VLAN» has the form of a VLAN, with its red', () => {
    open('vlans');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Nueva VLAN');
    expect(screen.getByLabelText(/^Red/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Crear VLAN' })).toBeTruthy();
  });

  it.each(['ip', 'hosts-fisicos', 'servidores-virtuales'])(
    '/inventario/%s/nueva does not exist yet: it says so, with the way back',
    (seccion) => {
      open(seccion);
      expect(screen.getByText('No encontramos esa página')).toBeTruthy();
      expect(screen.getByRole('link', { name: 'Volver al listado' }).getAttribute('href')).toBe(
        `/inventario/${seccion}`,
      );
      expect(screen.queryByRole('button', { name: /Crear/ })).toBeNull();
    },
  );
});

describe('saving', () => {
  it('creates the record and opens its detail', async () => {
    open('redes');
    await llenarRed();
    await waitFor(() => expect(navegar).toHaveBeenCalledWith('/inventario/redes/41'));
    expect(crearRegistro).toHaveBeenCalledWith('red', {
      nombre: 'Red núcleo',
      forti: { nombre: 'Forti núcleo' },
      activo: true,
    });
    expect(toast.success).toHaveBeenCalledWith('Red creada');
  });

  it('a VLAN cannot be saved without choosing its red from the list', async () => {
    open('vlans');
    await fireEvent.input(screen.getByLabelText(/^Nombre/), { target: { value: 'Servidores' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Crear VLAN' }));
    expect(await screen.findByText('Elige una red de la lista.')).toBeTruthy();
    expect(crearRegistro).not.toHaveBeenCalled();
  });

  it('a failure stays in the form and does not leave the screen', async () => {
    vi.mocked(crearRegistro).mockRejectedValue(
      new ApiError(409, 'nombre_duplicado', 'Ya existe una red vigente con ese nombre.', {
        fields: { nombre: 'Ya existe una red vigente con ese nombre.' },
      }),
    );
    open('redes');
    await llenarRed();
    expect(await screen.findByText('Ya existe una red vigente con ese nombre.')).toBeTruthy();
    expect(navegar).not.toHaveBeenCalled();
  });

  it('«Cancelar» goes back to the listing', async () => {
    open('vlans');
    await fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(navegar).toHaveBeenCalledWith('/inventario/vlans');
  });
});
