// The table of the listings (HU-16.2): what it draws, how the header says the order, and what it does with the states
// of a request. It asks for nothing: the page of the screen decides.
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import DataTable from './DataTable.svelte';
import type { Columna } from './tipos.ts';

interface Fila {
  id: number;
  nombre: string;
  ip: string | null;
  vlans: number;
}

const filas: Fila[] = [
  { id: 1, nombre: 'Red de servidores', ip: '10.0.0.1', vlans: 3 },
  { id: 2, nombre: 'Red de usuarios', ip: null, vlans: 12 },
];
const columnas: Columna<Fila>[] = [
  { clave: 'nombre', titulo: 'Nombre', ordenable: true },
  { clave: 'ip', titulo: 'IP', mono: true },
  { clave: 'vlans', titulo: 'VLANs', ordenable: true, alinear: 'derecha' },
];

const base = () => ({
  etiqueta: 'Redes',
  columnas,
  filas,
  total: 2,
  pagina: 1,
  tamano: 12 as const,
  onpagina: vi.fn(),
  ontamano: vi.fn(),
  onorden: vi.fn(),
});

describe('what it draws', () => {
  it('a table with its name, its headers and one row per record', () => {
    render(DataTable<Fila>, base());
    const table = screen.getByRole('table', { name: 'Redes' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent?.trim()),
    ).toEqual(['Nombre', 'IP', 'VLANs']);
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(screen.getByText('Red de servidores')).toBeTruthy();
    expect(within(table).getByText('12')).toBeTruthy();
  });

  it('an empty value says «No aplica» in a softer color, addresses go in monospace and numbers to the right', () => {
    render(DataTable<Fila>, base());
    expect(screen.getByText('No aplica').className).toContain('text-muted');
    expect(screen.getByText('10.0.0.1').className).toContain('font-mono');
    expect(within(screen.getByRole('table')).getByText('12').className).toContain('text-right');
    expect(screen.getByRole('columnheader', { name: 'VLANs' }).className).toContain('text-right');
  });

  it('every row has the same height and cuts what does not fit, with the whole text on hover', () => {
    render(DataTable<Fila>, base());
    for (const row of screen.getAllByRole('row').slice(1)) expect(row.className).toContain('h-11');
    const cell = screen.getByText('Red de servidores');
    expect(cell.className).toContain('truncate');
    expect(cell.getAttribute('title')).toBe('Red de servidores');
  });

  it('keeps the header in view while the rows scroll, and the footer outside of what scrolls', () => {
    render(DataTable<Fila>, base());
    expect(screen.getByRole('table').querySelector('thead')?.className).toContain('sticky');
    const scroller = screen.getByRole('table').parentElement!;
    expect(scroller.className).toContain('overflow-auto');
    expect(scroller.contains(screen.getByRole('combobox', { name: 'Registros por página' }))).toBe(
      false,
    );
  });

  it('a column can draw its own cell', () => {
    const celda = createRawSnippet<[Fila]>((fila) => ({
      render: () => `<a href="/inventario/redes/${fila().id}">Ver ${fila().nombre}</a>`,
    }));
    render(DataTable<Fila>, {
      ...base(),
      columnas: [{ clave: 'nombre', titulo: 'Nombre', celda }],
    });
    expect(screen.getByRole('link', { name: 'Ver Red de usuarios' }).getAttribute('href')).toBe(
      '/inventario/redes/2',
    );
  });

  it('the footer says which rows are on the page', () => {
    render(DataTable<Fila>, { ...base(), total: 40, tamano: 12 });
    expect(screen.getByText('Mostrando 1–2 de 40')).toBeTruthy();
  });
});

describe('a column that is a link (HU-17)', () => {
  interface Registro {
    id: number;
    nombre: string | null;
    otro: string;
  }
  const dibujar = (filas: Registro[]) =>
    render(DataTable<Registro>, {
      etiqueta: 'Registros',
      columnas: [
        {
          clave: 'nombre',
          titulo: 'Nombre',
          enlace: (fila: Registro) => `/inventario/redes/${fila.id}`,
        },
        { clave: 'otro', titulo: 'Otro' },
      ],
      filas,
      total: filas.length,
      pagina: 1,
      tamano: 12 as const,
      onpagina: vi.fn(),
      ontamano: vi.fn(),
    });

  it('writes the text of the cell as a link to where the column says, and only that column', () => {
    dibujar([{ id: 4, nombre: 'Red de servidores', otro: 'x' }]);
    const enlace = screen.getByRole('link', { name: 'Red de servidores' });
    expect(enlace.getAttribute('href')).toBe('/inventario/redes/4');
    expect(enlace.closest('td')).not.toBeNull();
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('a cell with nothing says «No aplica» and is not a link to nowhere', () => {
    dibujar([{ id: 4, nombre: null, otro: 'x' }]);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getAllByRole('cell')[0]!.textContent!.trim()).toBe('No aplica');
  });

  it('keeps the whole text in the title, as the other cells do', () => {
    dibujar([{ id: 4, nombre: 'Un nombre muy largo', otro: 'x' }]);
    expect(screen.getAllByRole('cell')[0]!.getAttribute('title')).toBe('Un nombre muy largo');
  });
});

describe('the marks of the state, the notice and the dimmed rows (HU-18)', () => {
  interface Registro {
    id: number;
    nombre: string;
    estado: string;
    pendientes: number;
  }
  const marcas: Record<string, 'lleno' | 'hueco' | 'ninguna'> = {
    Activo: 'lleno',
    Inactivo: 'hueco',
    Eliminado: 'ninguna',
  };
  const filas: Registro[] = [
    { id: 1, nombre: 'uno', estado: 'Activo', pendientes: 0 },
    { id: 2, nombre: 'dos', estado: 'Inactivo', pendientes: 2 },
    { id: 3, nombre: 'tres', estado: 'Eliminado', pendientes: 1 },
  ];
  const dibujar = (extra: Record<string, unknown> = {}) =>
    render(DataTable<Registro>, {
      etiqueta: 'Registros',
      columnas: [
        {
          clave: 'nombre',
          titulo: 'Nombre',
          enlace: (fila: Registro) => `/x/${fila.id}`,
          aviso: (fila: Registro) => (fila.pendientes > 0 ? 'Con campos pendientes' : undefined),
        },
        {
          clave: 'estado',
          titulo: 'Estado',
          marca: (fila: Registro) => marcas[fila.estado]!,
        },
      ],
      filas,
      total: 3,
      pagina: 1,
      tamano: 12 as const,
      onpagina: vi.fn(),
      ontamano: vi.fn(),
      ...extra,
    });
  const fila = (nombre: string) => screen.getByRole('link', { name: nombre }).closest('tr')!;

  it('Activo has a full circle, Inactivo a hollow one and Eliminado none; the text is always there', () => {
    dibujar();
    const marca = (nombre: string) =>
      fila(nombre).querySelector('[data-marca]')?.getAttribute('data-marca');
    expect(marca('uno')).toBe('lleno');
    expect(marca('dos')).toBe('hueco');
    expect(marca('tres')).toBeUndefined();
    expect(within(fila('uno')).getByText('Activo')).toBeTruthy();
    expect(within(fila('dos')).getByText('Inactivo')).toBeTruthy();
    expect(within(fila('tres')).getByText('Eliminado')).toBeTruthy();
  });

  it('the circle is decoration: it is hidden from screen readers, the text says the state', () => {
    dibujar();
    for (const circulo of document.querySelectorAll('[data-marca]')) {
      expect(circulo.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('a notice draws an alert icon with its text as the name, only for the rows that have it', () => {
    dibujar();
    expect(screen.getAllByRole('img', { name: 'Con campos pendientes' })).toHaveLength(2);
    expect(within(fila('uno')).queryByRole('img')).toBeNull();
    const icono = within(fila('dos')).getByRole('img', { name: 'Con campos pendientes' });
    expect(icono.getAttribute('title')).toBe('Con campos pendientes');
    // next to the link, not instead of it
    expect(within(fila('dos')).getByRole('link', { name: 'dos' })).toBeTruthy();
  });

  it('dims the rows that the screen says (the eliminated ones), and only those', () => {
    dibujar({ atenuada: (f: Registro) => f.estado === 'Eliminado' });
    expect(fila('tres').className).toContain('opacity-60');
    expect(fila('uno').className).not.toContain('opacity-60');
    expect(fila('dos').className).not.toContain('opacity-60');
  });

  it('without `atenuada` no row is dimmed', () => {
    dibujar();
    for (const f of ['uno', 'dos', 'tres']) expect(fila(f).className).not.toContain('opacity-60');
  });
});

describe('the values of a catalog (D-64)', () => {
  it('criticidad, tipo de componente and the like are plain text: no box, no label, no element at all in the cell', () => {
    interface Servicio {
      id: number;
      nombre: string;
      criticidad: string;
      despliegue: string;
    }
    render(DataTable<Servicio>, {
      etiqueta: 'Aplicaciones',
      columnas: [
        { clave: 'nombre', titulo: 'Nombre' },
        { clave: 'criticidad', titulo: 'Criticidad' },
        { clave: 'despliegue', titulo: 'Despliegue' },
      ],
      filas: [
        { id: 1, nombre: 'Portal', criticidad: 'Crítica (Tier 1)', despliegue: 'Contenedor' },
      ],
      total: 1,
      pagina: 1,
      tamano: 12 as const,
      onpagina: vi.fn(),
      ontamano: vi.fn(),
    });
    for (const text of ['Crítica (Tier 1)', 'Contenedor']) {
      const cell = screen.getByText(text);
      expect(cell.tagName).toBe('TD');
      expect(cell.children).toHaveLength(0);
    }
  });
});

describe('the order', () => {
  it('says which column is sorted and how, and the others are not', () => {
    render(DataTable<Fila>, { ...base(), orden: 'nombre', dir: 'desc' });
    expect(screen.getByRole('columnheader', { name: /Nombre/ }).getAttribute('aria-sort')).toBe(
      'descending',
    );
    expect(screen.getByRole('columnheader', { name: /VLANs/ }).getAttribute('aria-sort')).toBe(
      'none',
    );
    // a column that does not sort says nothing about it
    expect(screen.getByRole('columnheader', { name: 'IP' }).hasAttribute('aria-sort')).toBe(false);
  });

  it('ascending is the one without a direction', () => {
    render(DataTable<Fila>, { ...base(), orden: 'vlans' });
    expect(screen.getByRole('columnheader', { name: /VLANs/ }).getAttribute('aria-sort')).toBe(
      'ascending',
    );
  });

  it('a click on a header that sorts tells which one; one that does not sort is not a button', async () => {
    const props = base();
    render(DataTable<Fila>, props);
    await fireEvent.click(screen.getByRole('button', { name: /VLANs/ }));
    expect(props.onorden).toHaveBeenCalledWith('vlans');
    expect(
      within(screen.getByRole('columnheader', { name: 'IP' })).queryByRole('button'),
    ).toBeNull();
  });
});

describe('the pages', () => {
  it('tells the page and the size that the person chose', async () => {
    const props = { ...base(), total: 40 };
    render(DataTable<Fila>, props);
    await fireEvent.click(screen.getByRole('button', { name: 'Página 2' }));
    expect(props.onpagina).toHaveBeenCalledWith(2);
    await fireEvent.change(screen.getByRole('combobox', { name: 'Registros por página' }), {
      target: { value: '50' },
    });
    expect(props.ontamano).toHaveBeenCalledWith(50);
  });

  it('a page past the end says so and still lets the person go back', () => {
    render(DataTable<Fila>, { ...base(), filas: [], total: 30, pagina: 9 });
    expect(screen.getByText(/Esta página ya no tiene registros/)).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Paginación' })).toBeTruthy();
  });

  it('warns when "todos" was cut', () => {
    render(DataTable<Fila>, { ...base(), tamano: 'todos', total: 7000, truncado: true });
    expect(screen.getByRole('status').textContent).toContain(
      'Se muestran las primeras 2 filas de 7000',
    );
  });
});

describe('the states', () => {
  it('says it is loading, and busy', () => {
    const { container } = render(DataTable<Fila>, {
      ...base(),
      filas: [],
      total: 0,
      cargando: true,
    });
    expect(screen.getByRole('status').textContent).toContain('Cargando');
    expect(container.querySelector('section')?.getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('keeps the rows that are here, dimmed, while another page comes', () => {
    render(DataTable<Fila>, { ...base(), actualizando: true });
    expect(screen.getByText('Red de servidores')).toBeTruthy();
    expect(screen.getByRole('table').parentElement?.className).toContain('opacity-60');
  });

  it('shows the error and lets the person try again', async () => {
    const onreintentar = vi.fn();
    render(DataTable<Fila>, {
      ...base(),
      error: 'No se pudo conectar con el servidor.',
      onreintentar,
    });
    expect(screen.getByRole('alert').textContent).toContain('No se pudo conectar');
    await fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onreintentar).toHaveBeenCalled();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('shows what the screen says when there is nothing', () => {
    const vacio = createRawSnippet(() => ({ render: () => '<p>Todavía no hay redes</p>' }));
    render(DataTable<Fila>, { ...base(), filas: [], total: 0, vacio });
    expect(screen.getByText('Todavía no hay redes')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Paginación' })).toBeNull();
  });
});
