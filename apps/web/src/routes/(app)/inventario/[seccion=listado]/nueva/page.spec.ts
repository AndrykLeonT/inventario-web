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

  it('«Nuevo proyecto» has its way back, its title and the form of a proyecto', () => {
    open('proyectos');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Nuevo proyecto');
    expect(screen.getByRole('link', { name: 'Proyectos' }).getAttribute('href')).toBe(
      '/inventario/proyectos',
    );
    expect(screen.getByRole('button', { name: 'Crear proyecto' })).toBeTruthy();
  });

  it.each([
    ['aplicaciones', 'Nueva aplicación', 'Crear aplicación'],
    ['apis', 'Nueva API', 'Crear API'],
    ['bases-de-datos', 'Nueva base de datos', 'Crear base de datos'],
  ])('«%s» has its title and the form of its servicio', (seccion, titulo, boton) => {
    open(seccion);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(titulo);
    expect(
      screen.getByRole('link', {
        name: { aplicaciones: 'Aplicaciones', apis: 'APIs', 'bases-de-datos': 'Bases de datos' }[
          seccion
        ],
      }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: boton })).toBeTruthy();
  });

  it('«Nueva VLAN» has the form of a VLAN, with its red', () => {
    open('vlans');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Nueva VLAN');
    expect(screen.getByLabelText(/^Red/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Crear VLAN' })).toBeTruthy();
  });

  it.each(['panel', 'algo-que-no-existe'])(
    '/inventario/%s/nueva is not a form of the inventory: it says so, with the way back',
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

describe('the alta of an IP', () => {
  it('«Nueva IP» has its title, its way back and the form of an IP', () => {
    open('ip');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Nueva IP');
    expect(screen.getByRole('link', { name: 'IP' }).getAttribute('href')).toBe('/inventario/ip');
    expect(screen.getByLabelText(/^Dirección IP/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Crear IP' })).toBeTruthy();
  });

  it('does not save an IP without its VLAN', async () => {
    open('ip');
    await fireEvent.input(screen.getByLabelText(/^Dirección IP/), {
      target: { value: '10.7.1.9' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Crear IP' }));
    // the VLAN is required: the form does not save without it
    expect(await screen.findByText('Elige una VLAN de la lista.')).toBeTruthy();
    expect(crearRegistro).not.toHaveBeenCalled();
  });
});

describe('the alta of a host físico', () => {
  it('«Nuevo host físico» has its title, its way back and the form of a host', () => {
    open('hosts-fisicos');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Nuevo host físico');
    expect(screen.getByRole('link', { name: 'Hosts físicos' }).getAttribute('href')).toBe(
      '/inventario/hosts-fisicos',
    );
    expect(screen.getByLabelText(/^Nombre o dominio/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Crear host físico' })).toBeTruthy();
  });

  it('creates the host and opens its detail', async () => {
    vi.mocked(crearRegistro).mockResolvedValue({ id: 52 });
    open('hosts-fisicos');
    await fireEvent.input(screen.getByLabelText(/^Nombre o dominio/), {
      target: { value: 'host-01.ejemplo.test' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Crear host físico' }));
    await waitFor(() => expect(navegar).toHaveBeenCalledWith('/inventario/hosts-fisicos/52'));
    expect(crearRegistro).toHaveBeenCalledWith('host_fisico', {
      nombre: 'host-01.ejemplo.test',
      activo: true,
    });
    expect(toast.success).toHaveBeenCalledWith('Host físico creado');
  });
});

describe('the alta of a servidor virtual', () => {
  it('«Nuevo servidor virtual» has its title, its way back and the form', () => {
    open('servidores-virtuales');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Nuevo servidor virtual');
    expect(screen.getByRole('link', { name: 'Servidores virtuales' }).getAttribute('href')).toBe(
      '/inventario/servidores-virtuales',
    );
    expect(screen.getByLabelText(/^Host físico/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Crear servidor virtual' })).toBeTruthy();
  });

  it('does not save one without its host', async () => {
    open('servidores-virtuales');
    await fireEvent.input(screen.getByLabelText(/^Nombre/), { target: { value: 'vm-web-01' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Crear servidor virtual' }));
    expect(await screen.findByText('Elige un host físico de la lista.')).toBeTruthy();
    expect(crearRegistro).not.toHaveBeenCalled();
  });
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
