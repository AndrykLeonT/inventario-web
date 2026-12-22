// The listings of the inventory (HU-16.2): what the screen asks of the API for each address, what it does when the
// person types, sorts or changes page, and what it shows when something goes wrong. The API is a fake.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListadoFila, ListadoRespuesta } from '@inventario/shared';
import { ApiError } from '#lib/api/client.ts';
import { flujoRestaurar } from '#lib/eliminacion.ts';
import { SECCIONES_LISTADO } from '#lib/listado-columnas.ts';
import { pedirListado } from '#lib/listado.ts';
import { pedirOpciones } from '#lib/listado-opciones.ts';
import { route } from '#lib/testing/route.svelte.ts';
import { params } from '../../../../params.ts';
import Page from './+page.svelte';

const navegar = vi.hoisted(() => vi.fn());
vi.mock('$app/state', async () => ({
  page: (await import('#lib/testing/route.svelte.ts')).route,
}));
vi.mock('$app/navigation', () => ({ goto: navegar }));
vi.mock('#lib/eliminacion.ts', () => ({ flujoRestaurar: vi.fn() }));
vi.mock('#lib/listado-opciones.ts', () => ({ pedirOpciones: vi.fn() }));
vi.mock('#lib/listado.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/listado.ts')>()),
  pedirListado: vi.fn(),
}));

const fila = (id: number, extra: Partial<ListadoFila> = {}): ListadoFila => ({
  id,
  estado: 'activo',
  eliminado: false,
  pendientes: [],
  nombre: `Red ${id}`,
  descripcion: `Descripción ${id}`,
  vlans: id,
  ...extra,
});
const respuesta = (extra: Partial<ListadoRespuesta> = {}): ListadoRespuesta => ({
  filas: [fila(1), fila(2, { estado: 'inactivo' }), fila(3, { eliminado: true })],
  total: 40,
  pagina: 1,
  tamano: 12,
  truncado: false,
  ...extra,
});

function open(seccion: string, search = '') {
  route.url = new URL(`http://localhost/inventario/${seccion}${search}`);
  route.params = { seccion };
  return render(Page);
}
const lastGoto = () => String(navegar.mock.calls.at(-1)?.[0]);

beforeEach(() => {
  navegar.mockReset();
  vi.mocked(pedirListado).mockReset().mockResolvedValue(respuesta());
  vi.mocked(pedirOpciones)
    .mockReset()
    .mockImplementation(async (origen) =>
      origen.tipo === 'fija'
        ? origen.opciones
        : [
            { valor: '3', etiqueta: 'Servidores' },
            { valor: '4', etiqueta: 'Usuarios' },
          ],
    );
});
afterEach(() => vi.useRealTimers());

describe('what it asks for', () => {
  it('the entity of the address, with nothing else when the address has nothing else', async () => {
    open('redes');
    await screen.findByText('Red 1');
    expect(pedirListado).toHaveBeenCalledWith('red', {});
  });

  it.each(Object.entries(SECCIONES_LISTADO))(
    '%s: the columns of its design and its entity',
    async (seccion, def) => {
      open(seccion);
      await screen.findByRole('table', { name: def.titulo });
      expect(pedirListado).toHaveBeenCalledWith(def.entidad, {});
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(def.titulo);
      expect(screen.getAllByRole('columnheader').map((h) => h.textContent?.trim())).toEqual(
        def.columnas.map((c) => c.titulo),
      );
    },
  );

  it('what the address says: the text, the order, the size and the page', async () => {
    open('vlans', '?buscar=srv&orden=red&dir=desc&tamano=25&pagina=3');
    await screen.findByRole('table');
    expect(pedirListado).toHaveBeenCalledWith('vlan', {
      buscar: 'srv',
      orden: 'red',
      dir: 'desc',
      tamano: 25,
      pagina: 3,
    });
    expect((screen.getByRole('searchbox', { name: 'Buscar' }) as HTMLInputElement).value).toBe(
      'srv',
    );
    expect(screen.getByRole('columnheader', { name: /Red/ }).getAttribute('aria-sort')).toBe(
      'descending',
    );
  });

  it('ignores what the address has that is not valid', async () => {
    open('redes', '?orden=contrasena&pagina=abc&tamano=13');
    await screen.findByText('Red 1');
    expect(pedirListado).toHaveBeenCalledWith('red', {});
  });

  it.each([
    ['redes', 'nombre', 'Red 1'],
    ['vlans', 'nombre', 'Red 1'],
    ['ip', 'direccion', '10.0.0.1'],
    ['hosts-fisicos', 'nombre', 'Red 1'],
    ['servidores-virtuales', 'nombre', 'Red 1'],
  ])(
    '%s: the %s of each row leads to the detail of that record (HU-17)',
    async (seccion, clave, texto) => {
      vi.mocked(pedirListado).mockResolvedValue(
        respuesta({ filas: [fila(5, { [clave]: texto })] }),
      );
      open(seccion, '');
      const enlace = await screen.findByRole('link', { name: texto });
      expect(enlace.getAttribute('href')).toBe(`/inventario/${seccion}/5`);
      // only the first column is a link
      expect(within(screen.getByRole('table')).getAllByRole('link')).toHaveLength(1);
    },
  );

  it('only the listings that exist have an address', () => {
    const valid = (param: string) =>
      !('issues' in (params.listado['~standard'].validate(param) as object));
    expect(
      [
        'redes',
        'vlans',
        'ip',
        'hosts-fisicos',
        'servidores-virtuales',
        'proyectos',
        'aplicaciones',
        'apis',
        'bases-de-datos',
      ].every(valid),
    ).toBe(true);
    for (const other of ['base-de-datos', 'panel', '__proto__', 'constructor', 'red', '']) {
      expect(valid(other), other).toBe(false);
    }
  });
});

describe('what it shows', () => {
  it('the rows with the state written out, and the footer', async () => {
    open('redes');
    await screen.findByText('Red 1');
    const table = screen.getByRole('table', { name: 'Redes' });
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(within(table).getByText('Activo')).toBeTruthy();
    expect(within(table).getByText('Inactivo')).toBeTruthy();
    expect(within(table).getByText('Eliminado')).toBeTruthy();
    expect(screen.getByText('Mostrando 1–3 de 40')).toBeTruthy();
  });

  it('the IP with its address as the first column and the equipment that has it', async () => {
    vi.mocked(pedirListado).mockResolvedValue(
      respuesta({
        filas: [
          fila(1, {
            direccion: '10.0.0.9',
            vlan: 'Servidores',
            nombre: null,
            tipo_asignacion: 'Fija',
            equipo: 'srv-01',
          }),
          fila(2, {
            direccion: '10.0.0.10',
            vlan: 'Servidores',
            nombre: 'Balanceador',
            tipo_asignacion: 'Fija',
            equipo: null,
          }),
        ],
        total: 2,
      }),
    );
    open('ip');
    await screen.findByText('10.0.0.9');
    expect(screen.getByText('srv-01')).toBeTruthy();
    expect(screen.getByText('Balanceador')).toBeTruthy();
    expect(within(screen.getByRole('table')).getAllByText('No aplica')).toHaveLength(2);
  });

  it('says there is nothing, or that nothing matches', async () => {
    vi.mocked(pedirListado).mockResolvedValue(respuesta({ filas: [], total: 0 }));
    const first = open('redes');
    expect(await screen.findByText('Todavía no hay redes')).toBeTruthy();
    first.unmount();
    open('redes', '?buscar=zzz');
    expect(await screen.findByText('No encontramos redes con esa búsqueda')).toBeTruthy();
  });

  it('shows the error of the API and asks again when the person says so', async () => {
    vi.mocked(pedirListado).mockRejectedValueOnce(
      new ApiError(500, 'network_error', 'No se pudo conectar con el servidor.'),
    );
    open('redes');
    expect((await screen.findByRole('alert')).textContent).toContain('No se pudo conectar');
    await fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Red 1')).toBeTruthy();
    expect(pedirListado).toHaveBeenCalledTimes(2);
  });

  it('only the answer to the last request counts', async () => {
    let slow!: (value: ListadoRespuesta) => void;
    vi.mocked(pedirListado).mockImplementationOnce(
      () => new Promise((resolve) => (slow = resolve)),
    );
    open('redes');
    await waitFor(() => expect(pedirListado).toHaveBeenCalledTimes(1));
    // the address changes (another page) and its answer arrives first
    vi.mocked(pedirListado).mockResolvedValueOnce(respuesta({ filas: [fila(21)], pagina: 2 }));
    route.url = new URL('http://localhost/inventario/redes?pagina=2');
    expect(await screen.findByText('Red 21')).toBeTruthy();
    expect(pedirListado).toHaveBeenLastCalledWith('red', { pagina: 2 });
    slow(respuesta({ filas: [fila(99, { nombre: 'Respuesta vieja' })] }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByText('Respuesta vieja')).toBeNull();
    expect(screen.getByText('Red 21')).toBeTruthy();
  });

  it('keeps the rows that are on the screen, dimmed, while the next page comes', async () => {
    open('redes');
    await screen.findByText('Red 1');
    let next!: (value: ListadoRespuesta) => void;
    vi.mocked(pedirListado).mockImplementationOnce(
      () => new Promise((resolve) => (next = resolve)),
    );
    route.url = new URL('http://localhost/inventario/redes?pagina=2');
    await waitFor(() =>
      expect(screen.getByRole('table').parentElement?.className).toContain('opacity-60'),
    );
    expect(screen.getByText('Red 1')).toBeTruthy();
    next(respuesta({ filas: [fila(13)], pagina: 2 }));
    expect(await screen.findByText('Red 13')).toBeTruthy();
    expect(screen.queryByText('Red 1')).toBeNull();
  });

  it('opening another listing does not show the rows of the one before', async () => {
    open('redes');
    await screen.findByText('Red 1');
    let next!: (value: ListadoRespuesta) => void;
    vi.mocked(pedirListado).mockImplementationOnce(
      () => new Promise((resolve) => (next = resolve)),
    );
    route.params = { seccion: 'vlans' };
    route.url = new URL('http://localhost/inventario/vlans');
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Cargando'));
    expect(screen.queryByText('Red 1')).toBeNull();
    next(respuesta({ filas: [fila(7, { nombre: 'VLAN Siete' })] }));
    expect(await screen.findByText('VLAN Siete')).toBeTruthy();
  });

  it('when the address changes by itself ("atrás") the box says what the address says', async () => {
    open('redes', '?buscar=ser');
    await screen.findByText('Red 1');
    route.url = new URL('http://localhost/inventario/redes');
    await waitFor(() =>
      expect((screen.getByRole('searchbox', { name: 'Buscar' }) as HTMLInputElement).value).toBe(
        '',
      ),
    );
  });
});

describe('what the person does', () => {
  it('typing narrows the list as they write: it asks again with the text, from the first page, replacing the history', async () => {
    open('redes', '?pagina=3&tamano=25');
    await screen.findByText('Red 1');
    vi.useFakeTimers();
    await fireEvent.input(screen.getByRole('searchbox', { name: 'Buscar' }), {
      target: { value: ' ser ' },
    });
    expect(navegar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(199);
    expect(navegar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(lastGoto()).toBe('/inventario/redes?buscar=ser&tamano=25');
    expect(navegar.mock.calls.at(-1)?.[1]).toEqual({ reset: false, replace: true });
  });

  it('keeps writing without asking for every letter: only the last one is asked', async () => {
    open('redes');
    await screen.findByText('Red 1');
    vi.useFakeTimers();
    const box = screen.getByRole('searchbox', { name: 'Buscar' });
    for (const text of ['s', 'se', 'ser']) {
      await fireEvent.input(box, { target: { value: text } });
      await vi.advanceTimersByTimeAsync(100);
    }
    await vi.advanceTimersByTimeAsync(200);
    expect(navegar).toHaveBeenCalledTimes(1);
    expect(lastGoto()).toBe('/inventario/redes?buscar=ser');
  });

  it('erasing the text goes back to the whole list', async () => {
    open('redes', '?buscar=ser');
    await screen.findByText('Red 1');
    vi.useFakeTimers();
    await fireEvent.input(screen.getByRole('searchbox', { name: 'Buscar' }), {
      target: { value: '' },
    });
    await vi.advanceTimersByTimeAsync(200);
    expect(lastGoto()).toBe('/inventario/redes');
  });

  it('"Quitar búsqueda" empties the box and the address', async () => {
    open('redes', '?buscar=ser&pagina=2');
    await screen.findByText('Red 1');
    await fireEvent.click(screen.getByRole('button', { name: 'Quitar búsqueda' }));
    expect(lastGoto()).toBe('/inventario/redes');
    expect((screen.getByRole('searchbox', { name: 'Buscar' }) as HTMLInputElement).value).toBe('');
  });

  it('a click on a header sorts ascending, then descending, then goes back to the default; always from the first page', async () => {
    open('redes', '?pagina=3');
    await screen.findByText('Red 1');
    await fireEvent.click(screen.getByRole('button', { name: /Nombre/ }));
    expect(lastGoto()).toBe('/inventario/redes?orden=nombre');
    expect(navegar.mock.calls.at(-1)?.[1]).toEqual({ reset: false, replace: false });
  });

  it('the second click is descending and the third one clears the order', async () => {
    const first = open('redes', '?orden=nombre');
    await screen.findByText('Red 1');
    await fireEvent.click(screen.getByRole('button', { name: /Nombre/ }));
    expect(lastGoto()).toBe('/inventario/redes?orden=nombre&dir=desc');
    first.unmount();
    open('redes', '?orden=nombre&dir=desc&tamano=50');
    await screen.findByText('Red 1');
    await fireEvent.click(screen.getByRole('button', { name: /Nombre/ }));
    expect(lastGoto()).toBe('/inventario/redes?tamano=50');
  });

  it('another page keeps the rest of the question', async () => {
    open('redes', '?buscar=ser&orden=vlans&dir=desc');
    await screen.findByText('Red 1');
    await fireEvent.click(screen.getByRole('button', { name: 'Página 2' }));
    expect(lastGoto()).toBe('/inventario/redes?buscar=ser&orden=vlans&dir=desc&pagina=2');
  });

  it('another size goes back to the first page', async () => {
    open('redes', '?pagina=3');
    await screen.findByText('Red 1');
    await fireEvent.change(screen.getByRole('combobox', { name: 'Registros por página' }), {
      target: { value: '50' },
    });
    expect(lastGoto()).toBe('/inventario/redes?tamano=50');
    await fireEvent.change(screen.getByRole('combobox', { name: 'Registros por página' }), {
      target: { value: '12' },
    });
    expect(lastGoto()).toBe('/inventario/redes');
  });
});

describe('the filters', () => {
  const filtrosDe = (seccion: string) => SECCIONES_LISTADO[seccion]!.filtros.map((f) => f.etiqueta);

  it.each([
    ['redes', ['Forti', 'Estado de registro']],
    ['vlans', ['Red', 'Forti', 'Estado de registro']],
    ['ip', ['VLAN', 'Tipo de asignación', 'Disponibilidad', 'Estado de registro']],
    ['hosts-fisicos', ['Estado de registro']],
    ['servidores-virtuales', ['Host físico', 'Sistema operativo', 'Estado de registro']],
  ])(
    '%s: the dropdowns of its design, and the box of the eliminated',
    async (seccion, esperados) => {
      open(seccion);
      await screen.findByRole('table');
      expect(filtrosDe(seccion!)).toEqual(esperados);
      for (const nombre of esperados as string[]) {
        expect(screen.getByRole('combobox', { name: nombre }), nombre).toBeTruthy();
      }
      expect(screen.getAllByRole('combobox')).toHaveLength((esperados as string[]).length + 1); // + page size
      expect(screen.getByRole('checkbox', { name: 'Mostrar eliminados' })).toBeTruthy();
    },
  );

  it('fills the dropdowns from where each one comes, and the fixed ones from the start', async () => {
    open('ip');
    await screen.findByRole('table');
    await waitFor(() => {
      const vlan = screen.getByRole('combobox', { name: 'VLAN' });
      expect(
        within(vlan)
          .getAllByRole('option')
          .map((o) => o.textContent),
      ).toEqual(['VLAN: todas', 'Servidores', 'Usuarios']);
    });
    expect(
      within(screen.getByRole('combobox', { name: 'Disponibilidad' }))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Disponibilidad: todas', 'Asignada', 'Libre']);
    expect(pedirOpciones).toHaveBeenCalledWith({ tipo: 'listado', entidad: 'vlan' });
    expect(pedirOpciones).toHaveBeenCalledWith({
      tipo: 'catalogo',
      catalogo: 'tipo_asignacion_ip',
    });
  });

  it('asks the API with what the address says, and shows it as chips', async () => {
    open('ip', '?vlan_id=3&disponibilidad=libre&estado=activo&eliminados=incluir&buscar=10');
    await screen.findByRole('table');
    expect(pedirListado).toHaveBeenCalledWith('ip', {
      buscar: '10',
      estado: 'activo',
      eliminados: 'incluir',
      disponibilidad: 'libre',
      filtros: { vlan_id: 3 },
    });
    const chips = screen.getByRole('group', { name: 'Filtros activos' });
    await waitFor(() => expect(within(chips).getByText(/VLAN: Servidores/)).toBeTruthy());
    expect(within(chips).getByText(/Disponibilidad: Libre/)).toBeTruthy();
    expect(within(chips).getByText(/Estado de registro: Activo/)).toBeTruthy();
    expect(
      (screen.getByRole('checkbox', { name: 'Mostrar eliminados' }) as HTMLInputElement).checked,
    ).toBe(true);
  });

  it('ignores the filters that belong to another listing', async () => {
    open('redes', '?vlan_id=3&disponibilidad=libre');
    await screen.findByText('Red 1');
    expect(pedirListado).toHaveBeenCalledWith('red', {});
    expect(screen.queryByRole('group', { name: 'Filtros activos' })).toBeNull();
  });

  it('choosing one asks again from the first page and keeps the search and the rest of the filters', async () => {
    open('ip', '?buscar=srv&pagina=3&estado=activo');
    await screen.findByRole('table');
    await fireEvent.change(screen.getByRole('combobox', { name: 'Disponibilidad' }), {
      target: { value: 'libre' },
    });
    expect(lastGoto()).toBe('/inventario/ip?buscar=srv&estado=activo&disponibilidad=libre');
    expect(navegar.mock.calls.at(-1)?.[1]).toEqual({ reset: false, replace: false });
    await within(screen.getByRole('combobox', { name: 'VLAN' })).findByRole('option', {
      name: 'Servidores',
    });
    await fireEvent.change(screen.getByRole('combobox', { name: 'VLAN' }), {
      target: { value: '4' },
    });
    expect(lastGoto()).toBe('/inventario/ip?buscar=srv&estado=activo&vlan_id=4');
  });

  it('«todas» takes that filter off and leaves the rest', async () => {
    open('ip', '?vlan_id=3&tipo_asignacion_id=2&estado=inactivo');
    await screen.findByRole('table');
    await within(screen.getByRole('combobox', { name: 'VLAN' })).findByRole('option', {
      name: 'Servidores',
    });
    await fireEvent.change(screen.getByRole('combobox', { name: 'VLAN' }), {
      target: { value: '' },
    });
    expect(lastGoto()).toBe('/inventario/ip?estado=inactivo&tipo_asignacion_id=2');
    await fireEvent.change(screen.getByRole('combobox', { name: 'Estado de registro' }), {
      target: { value: '' },
    });
    expect(lastGoto()).toBe('/inventario/ip?vlan_id=3&tipo_asignacion_id=2');
  });

  it('the box of the eliminated adds and takes off «eliminados»', async () => {
    const first = open('redes');
    await screen.findByText('Red 1');
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Mostrar eliminados' }));
    expect(lastGoto()).toBe('/inventario/redes?eliminados=incluir');
    first.unmount();
    open('redes', '?eliminados=incluir&pagina=2');
    await screen.findByText('Red 1');
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Mostrar eliminados' }));
    expect(lastGoto()).toBe('/inventario/redes');
  });

  it('the ✕ of a chip takes that filter off; «Quitar filtros» takes them all off but keeps the search', async () => {
    open('ip', '?buscar=srv&vlan_id=3&disponibilidad=libre&eliminados=incluir&pagina=2');
    await screen.findByRole('table');
    await waitFor(() => screen.getByRole('button', { name: 'Quitar filtro VLAN: Servidores' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Quitar filtro VLAN: Servidores' }));
    expect(lastGoto()).toBe('/inventario/ip?buscar=srv&eliminados=incluir&disponibilidad=libre');
    await fireEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(lastGoto()).toBe('/inventario/ip?buscar=srv');
  });

  it('an empty list because of the filters says so and offers to take everything off, search included', async () => {
    vi.mocked(pedirListado).mockResolvedValue(respuesta({ filas: [], total: 0 }));
    open('ip', '?buscar=zzz&disponibilidad=libre');
    expect(await screen.findByText('No encontramos IP con esos filtros')).toBeTruthy();
    // the one of the empty list, not the one of the bar
    const buttons = screen.getAllByRole('button', { name: 'Quitar filtros' });
    await fireEvent.click(buttons.at(-1)!);
    expect(lastGoto()).toBe('/inventario/ip');
    expect((screen.getByRole('searchbox', { name: 'Buscar' }) as HTMLInputElement).value).toBe('');
  });

  it('when the options cannot be loaded the dropdown is empty but the listing and the other filters work', async () => {
    vi.mocked(pedirOpciones).mockImplementation(async (origen) => {
      if (origen.tipo === 'fija') return origen.opciones;
      throw new Error('sin conexión');
    });
    open('ip');
    await screen.findByText('Red 1');
    await waitFor(() =>
      expect(
        within(screen.getByRole('combobox', { name: 'VLAN' })).getAllByRole('option'),
      ).toHaveLength(1),
    );
    await fireEvent.change(screen.getByRole('combobox', { name: 'Estado de registro' }), {
      target: { value: 'activo' },
    });
    expect(lastGoto()).toBe('/inventario/ip?estado=activo');
  });

  it('opening another listing asks for its own options', async () => {
    open('redes');
    await screen.findByRole('table');
    await waitFor(() =>
      expect(pedirOpciones).toHaveBeenCalledWith({ tipo: 'catalogo', catalogo: 'forti' }),
    );
    vi.mocked(pedirOpciones).mockClear();
    route.params = { seccion: 'vlans' };
    route.url = new URL('http://localhost/inventario/vlans');
    await waitFor(() =>
      expect(pedirOpciones).toHaveBeenCalledWith({ tipo: 'listado', entidad: 'red' }),
    );
  });
});

describe('the state and what is missing (HU-18)', () => {
  const rows = () =>
    respuesta({
      filas: [
        fila(1),
        fila(2, { estado: 'inactivo', pendientes: ['nombre'] }),
        fila(3, { eliminado: true, pendientes: ['cpu', 'ip'] }),
      ],
      total: 3,
    });
  const filaDe = (texto: string) => screen.getByText(texto).closest('tr')!;

  it.each([
    ['redes', 'nombre'],
    ['vlans', 'nombre'],
    ['ip', 'direccion'],
    ['hosts-fisicos', 'nombre'],
    ['servidores-virtuales', 'nombre'],
  ])('%s: the state has its mark, the eliminated row is dimmed', async (seccion, clave) => {
    vi.mocked(pedirListado).mockResolvedValue(
      respuesta({
        filas: [
          fila(1, { [clave]: 'uno' }),
          fila(2, { [clave]: 'dos', estado: 'inactivo' }),
          fila(3, { [clave]: 'tres', eliminado: true }),
        ],
        total: 3,
      }),
    );
    open(seccion);
    await screen.findByRole('link', { name: 'uno' });
    const marca = (texto: string) =>
      screen
        .getByRole('link', { name: texto })
        .closest('tr')!
        .querySelector('[data-marca]')
        ?.getAttribute('data-marca');
    expect(marca('uno')).toBe('lleno');
    expect(marca('dos')).toBe('hueco');
    expect(marca('tres')).toBeUndefined();
    expect(screen.getByRole('link', { name: 'tres' }).closest('tr')!.className).toContain(
      'opacity-60',
    );
    expect(screen.getByRole('link', { name: 'uno' }).closest('tr')!.className).not.toContain(
      'opacity-60',
    );
    expect(screen.getByRole('link', { name: 'dos' }).closest('tr')!.className).not.toContain(
      'opacity-60',
    );
  });

  it('the state still says its text, and Eliminado wins over Activo and Inactivo', async () => {
    vi.mocked(pedirListado).mockResolvedValue(rows());
    open('redes');
    await screen.findByRole('table');
    const texto = (nombre: string) =>
      within(screen.getByRole('link', { name: nombre }).closest('tr')!);
    expect(texto('Red 1').getByText('Activo')).toBeTruthy();
    expect(texto('Red 2').getByText('Inactivo')).toBeTruthy();
    expect(texto('Red 3').getByText('Eliminado')).toBeTruthy();
  });

  it('a record that is missing expected fields has the alert next to its name; a complete one does not', async () => {
    vi.mocked(pedirListado).mockResolvedValue(rows());
    open('redes');
    await screen.findByRole('table');
    const aviso = (nombre: string) =>
      within(screen.getByRole('link', { name: nombre }).closest('tr')!).queryByRole('img', {
        name: 'Con campos pendientes',
      });
    expect(aviso('Red 1')).toBeNull();
    expect(aviso('Red 2')).not.toBeNull();
    expect(aviso('Red 3')).not.toBeNull();
    // the alert is next to the link, not inside it: the name of the link stays the name of the record
    expect(screen.getByRole('link', { name: 'Red 2' })).toBeTruthy();
  });

  it('the box «Con campos pendientes» is off by default and asks nothing of the API', async () => {
    open('ip');
    await screen.findByRole('table');
    const box = screen.getByRole('checkbox', { name: 'Con campos pendientes' }) as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect(pedirListado).toHaveBeenCalledWith('ip', {});
  });

  it('turning it on goes to the first page, with the rest of the filters and the search', async () => {
    open('ip', '?buscar=srv&pagina=3&estado=activo');
    await screen.findByRole('table');
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Con campos pendientes' }));
    expect(lastGoto()).toBe('/inventario/ip?buscar=srv&estado=activo&pendientes=1');
  });

  it('turning it off takes only it off', async () => {
    open('ip', '?pendientes=1&estado=inactivo&eliminados=incluir');
    await screen.findByRole('table');
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Con campos pendientes' }));
    expect(lastGoto()).toBe('/inventario/ip?estado=inactivo&eliminados=incluir');
  });

  it('asks the API for the pending ones when the address says so, and the box shows it', async () => {
    open('servidores-virtuales', '?pendientes=1');
    await screen.findByRole('table');
    expect(pedirListado).toHaveBeenCalledWith('servidor_virtual', { pendientes: true });
    expect(
      (screen.getByRole('checkbox', { name: 'Con campos pendientes' }) as HTMLInputElement).checked,
    ).toBe(true);
  });

  it('«Quitar filtros» of the bar takes it off with the other filters, and keeps the search', async () => {
    open('ip', '?buscar=srv&pendientes=1&eliminados=incluir');
    await screen.findByRole('table');
    await fireEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(lastGoto()).toBe('/inventario/ip?buscar=srv');
  });

  it('an empty list because of this filter says «con esos filtros» and the button takes everything off', async () => {
    vi.mocked(pedirListado).mockResolvedValue(respuesta({ filas: [], total: 0 }));
    open('ip', '?pendientes=1');
    expect(await screen.findByText('No encontramos IP con esos filtros')).toBeTruthy();
    const botones = screen.getAllByRole('button', { name: 'Quitar filtros' });
    await fireEvent.click(botones.at(-1)!);
    expect(lastGoto()).toBe('/inventario/ip');
  });

  it('an optional value that is empty says «No aplica» in the cell', async () => {
    vi.mocked(pedirListado).mockResolvedValue(
      respuesta({ filas: [fila(1, { descripcion: null })], total: 1 }),
    );
    open('redes');
    await screen.findByRole('table');
    expect(within(filaDe('Red 1')).getByText('No aplica').className).toContain('text-muted');
  });
});

describe('the button to create (HU-07)', () => {
  it.each([
    ['redes', 'Nueva red', '/inventario/redes/nueva'],
    ['vlans', 'Nueva VLAN', '/inventario/vlans/nueva'],
    ['ip', 'Nueva IP', '/inventario/ip/nueva'],
    ['hosts-fisicos', 'Nuevo host físico', '/inventario/hosts-fisicos/nueva'],
    ['servidores-virtuales', 'Nuevo servidor virtual', '/inventario/servidores-virtuales/nueva'],
  ])('/inventario/%s offers «%s»', async (seccion, texto, href) => {
    open(seccion);
    await screen.findByText('Red 1');
    expect(screen.getByRole('link', { name: texto }).getAttribute('href')).toBe(href);
  });
});

describe('«Restaurar» in the rows that are eliminated (HU-15)', () => {
  beforeEach(() => vi.mocked(flujoRestaurar).mockReset().mockResolvedValue(true));

  it('is not there while the eliminated ones are not shown', async () => {
    open('redes');
    await screen.findByText('Red 1');
    expect(screen.queryByRole('columnheader', { name: 'Acciones' })).toBeNull();
  });

  it('is only in the eliminated row, restores it and asks the list again', async () => {
    open('redes', '?eliminados=incluir');
    await screen.findByText('Red 1');
    const botones = screen.getAllByRole('button', { name: 'Restaurar' });
    expect(botones).toHaveLength(1);
    await fireEvent.click(botones[0]!);
    expect(flujoRestaurar).toHaveBeenCalledWith('red', 3, 'Red 3');
    await waitFor(() => expect(pedirListado).toHaveBeenCalledTimes(2));
  });
});
