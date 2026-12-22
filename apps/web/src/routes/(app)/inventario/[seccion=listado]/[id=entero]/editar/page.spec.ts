// Editing a record of the infrastructure (HU-49): what the screen asks of the API for each address, what it shows while
// it waits and when something goes wrong, and what it does when the form saves. The API is a fake; the forms have their
// own tests.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EdicionRespuesta } from '@inventario/shared';
import { ApiError } from '#lib/api/client.ts';
import { guardarEdicion, pedirEdicion } from '#lib/edicion.ts';
import { toast } from '#lib/feedback/toast.svelte.ts';
import { route } from '#lib/testing/route.svelte.ts';
import Page from './+page.svelte';

const navegar = vi.hoisted(() => vi.fn());
vi.mock('$app/state', async () => ({
  page: (await import('#lib/testing/route.svelte.ts')).route,
}));
vi.mock('$app/navigation', () => ({ goto: navegar }));
vi.mock('#lib/edicion.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/edicion.ts')>()),
  pedirEdicion: vi.fn(),
  guardarEdicion: vi.fn(),
}));
// The suggestions are not what is tested here
vi.mock('#lib/sugerencias.ts', () => ({
  pedirSugerencias: vi.fn().mockResolvedValue([]),
  pedirParecido: vi.fn().mockResolvedValue({ exacto: null, similares: [] }),
}));

const host = (extra: Partial<EdicionRespuesta> = {}): EdicionRespuesta => ({
  entidad: 'host_fisico',
  id: 7,
  actualizadoEn: '2026-12-21T20:15:03.123Z',
  valores: {
    nombre: 'host-01.ejemplo.test',
    descripcion: 'Para bases',
    ipId: null,
    ubicacion: 'Rack 4',
    notas: null,
  },
  ...extra,
});

function open(seccion: string, id = '7') {
  route.url = new URL(`http://localhost/inventario/${seccion}/${id}/editar`);
  route.params = { seccion, id };
  return render(Page);
}

beforeEach(() => {
  navegar.mockReset();
  vi.mocked(pedirEdicion).mockReset().mockResolvedValue(host());
  vi.mocked(guardarEdicion).mockReset().mockResolvedValue({ id: 7 });
  vi.spyOn(toast, 'success').mockClear();
});

describe('the address', () => {
  it.each([
    ['redes', 'red'],
    ['vlans', 'vlan'],
    ['ip', 'ip'],
    ['hosts-fisicos', 'host_fisico'],
    ['servidores-virtuales', 'servidor_virtual'],
    ['proyectos', 'proyecto'],
    ['aplicaciones', 'aplicacion'],
    ['apis', 'api'],
    ['bases-de-datos', 'base_datos'],
  ])('/inventario/%s/7/editar asks for the form of the %s', async (seccion, entidad) => {
    vi.mocked(pedirEdicion).mockReturnValue(new Promise(() => {}));
    open(seccion);
    await waitFor(() => expect(pedirEdicion).toHaveBeenCalledWith(entidad, 7));
    expect(pedirEdicion).toHaveBeenCalledTimes(1);
  });

  it('a section that is not of the inventory is answered like a record that does not exist, without asking', () => {
    open('nada');
    expect(screen.getByText('No encontramos ese registro')).toBeTruthy();
    expect(pedirEdicion).not.toHaveBeenCalled();
  });
});

describe('the forms of proyectos and servicios', () => {
  it('a proyecto is edited with the form of the proyecto', async () => {
    vi.mocked(pedirEdicion).mockResolvedValue({
      entidad: 'proyecto',
      id: 4,
      actualizadoEn: '2026-12-21T20:15:03.123Z',
      valores: {
        nombre: 'Becas',
        descripcion: null,
        dependencia: { id: 3, valor: 'Educación' },
        area: null,
        notas: null,
      },
    });
    open('proyectos', '4');
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Editar proyecto');
    expect((screen.getByLabelText(/^Nombre del proyecto/) as HTMLInputElement).value).toBe('Becas');
  });

  it.each([
    ['aplicaciones', 'aplicacion', 'Editar aplicación'],
    ['apis', 'api', 'Editar API'],
  ])('/%s is edited with the form of the servicio', async (seccion, entidad, titulo) => {
    vi.mocked(pedirEdicion).mockResolvedValue({
      entidad,
      id: 5,
      actualizadoEn: '2026-12-21T20:15:03.123Z',
      valores: {
        nombre: 'Portal',
        proyectoId: { id: 4, valor: 'Becas' },
        consume: [{ id: 21, valor: 'API de pagos · Becas' }],
        consulta: [],
        notas: null,
      },
    } as EdicionRespuesta);
    open(seccion, '5');
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe(titulo);
    expect((screen.getByLabelText(/^Nombre/) as HTMLInputElement).value).toBe('Portal');
    expect(screen.getByText('API de pagos · Becas')).toBeTruthy();
  });
});

describe('what it shows', () => {
  it('while it waits, says it is loading', () => {
    vi.mocked(pedirEdicion).mockReturnValue(new Promise(() => {}));
    open('hosts-fisicos');
    expect(screen.getByRole('status').textContent).toContain('Cargando');
  });

  it('the form with the values of the record, its way back and its title', async () => {
    open('hosts-fisicos');
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe(
      'Editar host físico',
    );
    expect((screen.getByLabelText(/^Nombre/) as HTMLInputElement).value).toBe(
      'host-01.ejemplo.test',
    );
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Hosts físicos' }).getAttribute('href')).toBe(
      '/inventario/hosts-fisicos',
    );
    expect(screen.getByRole('link', { name: /Host físico #7/ }).getAttribute('href')).toBe(
      '/inventario/hosts-fisicos/7',
    );
    expect(document.title).toBe('Editar host físico · Inventario de servicios y solicitudes');
  });

  it('a record that does not exist', async () => {
    vi.mocked(pedirEdicion).mockRejectedValue(
      new ApiError(404, 'not_found', 'No se encontró ese registro.'),
    );
    open('hosts-fisicos', '99');
    expect(await screen.findByText('No encontramos ese registro')).toBeTruthy();
  });

  it('a record that is eliminated says that it has to be restored first, with the way to see it', async () => {
    vi.mocked(pedirEdicion).mockRejectedValue(
      new ApiError(409, 'registro_eliminado', 'El registro está eliminado.'),
    );
    open('hosts-fisicos');
    expect(await screen.findByText('Este registro está eliminado')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver el registro' }).getAttribute('href')).toBe(
      '/inventario/hosts-fisicos/7',
    );
  });

  it('any other failure shows its message', async () => {
    vi.mocked(pedirEdicion).mockRejectedValue(new ApiError(503, 'unavailable', 'Sin conexión.'));
    open('hosts-fisicos');
    expect((await screen.findByRole('alert')).textContent).toBe('Sin conexión.');
  });
});

describe('saving', () => {
  const guardar = async () =>
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar cambios' }));

  it('sends the data with the moment that the form was given, says so and goes to the detail', async () => {
    open('hosts-fisicos');
    await fireEvent.input(await screen.findByLabelText(/^Nombre/), {
      target: { value: 'host-02.ejemplo.test' },
    });
    await guardar();
    await waitFor(() => expect(guardarEdicion).toHaveBeenCalledTimes(1));
    expect(guardarEdicion).toHaveBeenCalledWith(
      'host_fisico',
      7,
      expect.objectContaining({ nombre: 'host-02.ejemplo.test', ubicacion: 'Rack 4' }),
      '2026-12-21T20:15:03.123Z',
    );
    await waitFor(() => expect(navegar).toHaveBeenCalledWith('/inventario/hosts-fisicos/7'));
    expect(toast.success).toHaveBeenCalledWith('Cambios guardados');
  });

  it('if somebody saved first, the form says so and stays where it is', async () => {
    vi.mocked(guardarEdicion).mockRejectedValue(
      new ApiError(
        409,
        'version_desactualizada',
        'Alguien más guardó cambios en este registro mientras lo editabas. Recarga la página para ver lo último y vuelve a intentarlo.',
      ),
    );
    open('hosts-fisicos');
    await guardar();
    expect((await screen.findByRole('alert')).textContent).toContain('Alguien más guardó cambios');
    expect(navegar).not.toHaveBeenCalled();
  });

  it('a message of the API goes under its field', async () => {
    vi.mocked(guardarEdicion).mockRejectedValue(
      new ApiError(409, 'nombre_duplicado', 'Ya existe un host con ese nombre.', {
        fields: { nombre: 'Ya existe un host con ese nombre.' },
      }),
    );
    open('hosts-fisicos');
    await guardar();
    expect(await screen.findByText('Ya existe un host con ese nombre.')).toBeTruthy();
    expect(navegar).not.toHaveBeenCalled();
  });

  it('«Cancelar» goes back to the detail without saving', async () => {
    open('hosts-fisicos');
    await fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }));
    expect(navegar).toHaveBeenCalledWith('/inventario/hosts-fisicos/7');
    expect(guardarEdicion).not.toHaveBeenCalled();
  });
});
