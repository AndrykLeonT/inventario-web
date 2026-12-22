// The detail of a record (HU-17): the header, the three tabs and what each one draws. It only draws what it is given.
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import type { CampoMostrado, GrupoMostrado, Pestana } from '#lib/detalle.ts';
import DetalleRegistro from './DetalleRegistro.svelte';

const campos: CampoMostrado[] = [
  { etiqueta: 'Dirección IP', valor: '10.0.0.9', mono: true, vacio: false },
  { etiqueta: 'Nombre', valor: 'No aplica', mono: false, vacio: true },
];
const grupos: GrupoMostrado[] = [
  {
    titulo: 'Red',
    relaciones: [
      {
        etiqueta: 'VLAN',
        vacio: 'Sin VLAN.',
        total: 1,
        enlaces: [
          { href: '/inventario/vlans/3', nombre: 'Servidores', tipo: 'VLAN', eliminado: false },
        ],
      },
    ],
  },
  {
    titulo: 'Asignada a',
    relaciones: [
      {
        etiqueta: 'Equipo',
        vacio: 'Esta dirección no está asignada a ningún equipo.',
        total: 0,
        enlaces: [],
      },
    ],
  },
];

const props = (extra: Record<string, unknown> = {}) => ({
  listadoHref: '/inventario/ip',
  listadoTitulo: 'IP',
  tipo: 'IP',
  titulo: '10.0.0.9',
  estado: 'Activo',
  eliminado: false,
  inactivo: false,
  marca: 'lleno' as const,
  pendientes: [] as string[],
  campos,
  notas: null,
  grupos,
  pestana: 'datos' as Pestana,
  hrefPestana: (p: Pestana) => `/inventario/ip/12${p === 'datos' ? '' : `?pestana=${p}`}`,
  ...extra,
});

describe('the header', () => {
  it('has the way back to the listing, the name and the state', () => {
    render(DetalleRegistro, props());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('10.0.0.9');
    expect(screen.getByTestId('estado').textContent!.trim()).toBe('Activo');
    const ruta = screen.getByRole('navigation', { name: 'Ruta' });
    expect(within(ruta).getByRole('link', { name: 'IP' }).getAttribute('href')).toBe(
      '/inventario/ip',
    );
  });

  it('the actions are in their place and off: they come with the editing of the inventory', () => {
    render(DetalleRegistro, props());
    const acciones = screen.getByRole('group', { name: 'Acciones' });
    const botones = within(acciones).getAllByRole('button') as HTMLButtonElement[];
    expect(botones.map((b) => b.textContent!.trim())).toEqual(['Editar', 'Inactivar', 'Eliminar']);
    expect(botones.every((b) => b.disabled)).toBe(true);
    expect(botones.every((b) => b.title === 'Todavía no disponible')).toBe(true);
  });

  it('«Inactivar» is on when the screen gives what it does, and the others stay off (HU-45)', async () => {
    const onCambiarEstado = vi.fn();
    render(DetalleRegistro, props({ onCambiarEstado }));
    const acciones = within(screen.getByRole('group', { name: 'Acciones' }));
    const inactivar = acciones.getByRole('button', { name: 'Inactivar' }) as HTMLButtonElement;
    expect(inactivar.disabled).toBe(false);
    expect(inactivar.title).toBe('');
    await fireEvent.click(inactivar);
    expect(onCambiarEstado).toHaveBeenCalledTimes(1);
    for (const name of ['Editar', 'Eliminar']) {
      expect((acciones.getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it('«Editar» is on when the screen gives what it does (HU-49)', async () => {
    const onEditar = vi.fn();
    render(DetalleRegistro, props({ onEditar }));
    const editar = within(screen.getByRole('group', { name: 'Acciones' })).getByRole('button', {
      name: 'Editar',
    }) as HTMLButtonElement;
    expect(editar.disabled).toBe(false);
    await fireEvent.click(editar);
    expect(onEditar).toHaveBeenCalledTimes(1);
  });

  it('«Eliminar» and «Restaurar» are on when the screen gives what they do, and wait (HU-15)', async () => {
    const onEliminar = vi.fn();
    const onRestaurar = vi.fn();
    const boton = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

    const vigente = render(DetalleRegistro, props({ onEliminar, onRestaurar }));
    await fireEvent.click(boton('Eliminar'));
    expect(onEliminar).toHaveBeenCalledTimes(1);
    vigente.unmount();

    const eliminado = render(DetalleRegistro, props({ eliminado: true, onEliminar, onRestaurar }));
    await fireEvent.click(boton('Restaurar'));
    expect(onRestaurar).toHaveBeenCalledTimes(1);
    eliminado.unmount();

    render(DetalleRegistro, props({ onEliminar, procesando: true }));
    expect(boton('Eliminar').disabled).toBe(true);
  });

  it('while the change is on its way the button waits', () => {
    render(DetalleRegistro, props({ onCambiarEstado: vi.fn(), cambiandoEstado: true }));
    const boton = screen.getByRole('button', { name: 'Inactivar' }) as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
  });

  it('an inactive record offers «Activar» instead of «Inactivar»', () => {
    render(DetalleRegistro, props({ estado: 'Inactivo', inactivo: true }));
    const nombres = within(screen.getByRole('group', { name: 'Acciones' }))
      .getAllByRole('button')
      .map((b) => b.textContent!.trim());
    expect(nombres).toEqual(['Editar', 'Activar', 'Eliminar']);
  });

  it('an eliminated record offers «Restaurar» (off too) and says so in a notice', () => {
    render(
      DetalleRegistro,
      props({
        estado: 'Eliminado',
        eliminado: true,
        avisoEliminado:
          'Eliminado por Marta Ríos · 02/11/2026 10:00. Se conserva con su historial.',
      }),
    );
    const botones = within(screen.getByRole('group', { name: 'Acciones' })).getAllByRole(
      'button',
    ) as HTMLButtonElement[];
    expect(botones.map((b) => b.textContent!.trim())).toEqual(['Restaurar']);
    expect(botones[0]!.disabled).toBe(true);
    const aviso = screen.getByRole('status');
    expect(aviso.textContent).toContain('Este registro está eliminado');
    expect(aviso.textContent).toContain('Eliminado por Marta Ríos');
  });

  it('a record that is not eliminated has no notice', () => {
    render(DetalleRegistro, props());
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('the tabs', () => {
  it('are three links, and the open one is the selected one', () => {
    render(DetalleRegistro, props({ pestana: 'relaciones' }));
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent!.trim())).toEqual([
      'Datos',
      'Relaciones',
      'Historial de cambios',
    ]);
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
    expect(tabs.map((t) => t.getAttribute('href'))).toEqual([
      '/inventario/ip/12',
      '/inventario/ip/12?pestana=relaciones',
      '/inventario/ip/12?pestana=historial',
    ]);
  });

  it('the panel is named by the tab that is open', () => {
    render(DetalleRegistro, props({ pestana: 'historial' }));
    expect(screen.getByRole('tabpanel', { name: 'Historial de cambios' })).toBeTruthy();
  });
});

describe('«Datos»', () => {
  it('writes each field with its label, and the empty ones softer', () => {
    render(DetalleRegistro, props());
    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByText('Dirección IP').nextElementSibling!.textContent!.trim()).toBe(
      '10.0.0.9',
    );
    expect(within(panel).getByText('Dirección IP').nextElementSibling!.className).toContain(
      'font-mono',
    );
    const vacio = within(panel).getByText('Nombre').nextElementSibling!;
    expect(vacio.textContent!.trim()).toBe('No aplica');
    expect(vacio.className).toContain('text-muted');
  });

  it('the notes come last, in a box of their own', () => {
    render(DetalleRegistro, props({ notas: 'Revisar con redes\nantes de cambiar' }));
    const panel = screen.getByRole('tabpanel');
    const notas = within(panel).getByRole('heading', { name: 'Notas' });
    expect(notas.parentElement!.textContent).toContain('Revisar con redes');
    // after the fields, not inside the same box
    const datos = within(panel).getByRole('region', { name: 'Datos de IP' });
    expect(datos.contains(notas)).toBe(false);
    expect(datos.compareDocumentPosition(notas) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('empty notes say «No aplica»', () => {
    render(DetalleRegistro, props({ notas: null }));
    const notas = screen.getByRole('heading', { name: 'Notas' });
    expect(notas.nextElementSibling!.textContent!.trim()).toBe('No aplica');
  });

  it('does not draw the relations', () => {
    render(DetalleRegistro, props());
    expect(screen.queryByText('Servidores')).toBeNull();
    expect(screen.queryByText(/historial de cambios todavía/)).toBeNull();
  });
});

describe('«Relaciones»', () => {
  it('draws each block with its links, and what is empty says so', () => {
    render(DetalleRegistro, props({ pestana: 'relaciones' }));
    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByRole('heading', { name: 'Red' })).toBeTruthy();
    const enlace = within(panel).getByRole('link', { name: /Servidores/ });
    expect(enlace.getAttribute('href')).toBe('/inventario/vlans/3');
    expect(enlace.textContent).toContain('VLAN');
    expect(within(panel).getByRole('heading', { name: 'Asignada a' })).toBeTruthy();
    expect(
      within(panel).getByText('Esta dirección no está asignada a ningún equipo.'),
    ).toBeTruthy();
  });

  it('a link to a record that is eliminated says «Eliminado»', () => {
    render(
      DetalleRegistro,
      props({
        pestana: 'relaciones',
        grupos: [
          {
            titulo: 'Equipo',
            relaciones: [
              {
                etiqueta: 'Host físico',
                vacio: '',
                total: 1,
                enlaces: [
                  {
                    href: '/inventario/hosts-fisicos/2',
                    nombre: 'Host viejo',
                    tipo: 'Host físico',
                    eliminado: true,
                  },
                ],
              },
            ],
          },
        ],
      }),
    );
    expect(screen.getByRole('link', { name: /Host viejo/ }).textContent).toContain('Eliminado');
  });

  it('a list that is cut offers its listing; one that is not does not', () => {
    render(
      DetalleRegistro,
      props({
        pestana: 'relaciones',
        grupos: [
          {
            titulo: 'Direcciones',
            relaciones: [
              {
                etiqueta: 'IP de esta VLAN',
                vacio: '',
                total: 250,
                enlaces: [
                  { href: '/inventario/ip/1', nombre: '10.0.0.1', tipo: 'IP', eliminado: false },
                ],
                verTodos: { href: '/inventario/ip?vlan_id=5', texto: 'Ver las 250 en el listado' },
              },
            ],
          },
        ],
      }),
    );
    expect(
      screen.getByRole('link', { name: 'Ver las 250 en el listado' }).getAttribute('href'),
    ).toBe('/inventario/ip?vlan_id=5');
    expect(screen.getByText('IP de esta VLAN (250)')).toBeTruthy();
  });
});

describe('«Historial de cambios»', () => {
  const conHistorial = createRawSnippet(() => ({
    render: () => '<p>Lo que dibuja la pantalla</p>',
  }));

  it('draws what the screen gives as the history (HU-19)', () => {
    render(DetalleRegistro, props({ pestana: 'historial', historial: conHistorial }));
    expect(
      within(screen.getByRole('tabpanel', { name: 'Historial de cambios' })).getByText(
        'Lo que dibuja la pantalla',
      ),
    ).toBeTruthy();
  });

  it('draws nothing of it in the other tabs', () => {
    render(DetalleRegistro, props({ pestana: 'datos', historial: conHistorial }));
    expect(screen.queryByText('Lo que dibuja la pantalla')).toBeNull();
  });
});

describe('the state mark and the notice of what is missing (HU-18)', () => {
  const marca = () => screen.getByTestId('estado').querySelector('[data-marca]');

  it('Activo has a full circle, Inactivo a hollow one and Eliminado none, always hidden from screen readers', () => {
    const activo = render(DetalleRegistro, props({ marca: 'lleno' }));
    expect(marca()?.getAttribute('data-marca')).toBe('lleno');
    expect(marca()?.getAttribute('aria-hidden')).toBe('true');
    activo.unmount();
    const inactivo = render(DetalleRegistro, props({ marca: 'hueco', estado: 'Inactivo' }));
    expect(marca()?.getAttribute('data-marca')).toBe('hueco');
    inactivo.unmount();
    render(DetalleRegistro, props({ marca: 'ninguna', estado: 'Eliminado', eliminado: true }));
    expect(marca()).toBeNull();
    expect(screen.getByTestId('estado').textContent!.trim()).toBe('Eliminado');
  });

  it('a record that is complete has no notice', () => {
    render(DetalleRegistro, props({ pendientes: [] }));
    expect(screen.queryByText('Este registro tiene campos pendientes')).toBeNull();
  });

  it('a record that is missing fields lists them in a notice', () => {
    render(DetalleRegistro, props({ pendientes: ['CPU', 'Asignada a'] }));
    const aviso = screen
      .getByText('Este registro tiene campos pendientes')
      .closest('[role=status]')!;
    expect(
      within(aviso as HTMLElement)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['CPU', 'Asignada a']);
  });

  it('comes before the tabs, so it is seen on any of them', () => {
    render(DetalleRegistro, props({ pendientes: ['CPU'], pestana: 'relaciones' }));
    const aviso = screen.getByText('Este registro tiene campos pendientes');
    const tabs = screen.getByRole('tablist');
    expect(aviso.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('an eliminated record that is also missing fields shows both notices', () => {
    render(
      DetalleRegistro,
      props({
        eliminado: true,
        estado: 'Eliminado',
        marca: 'ninguna',
        avisoEliminado: 'Eliminado por Marta.',
        pendientes: ['IP'],
      }),
    );
    expect(screen.getByText('Este registro está eliminado')).toBeTruthy();
    expect(screen.getByText('Este registro tiene campos pendientes')).toBeTruthy();
  });
});

describe('the respaldos of a base de datos (HU-13)', () => {
  const respaldo = (id: number, extra: Record<string, string | null> = {}) => ({
    id,
    nombre: null,
    ubicacion: null,
    ruta: null,
    frecuencia: null,
    notas: null,
    ...extra,
  });

  it('a record that does not have them (not a base de datos) has no section', () => {
    render(DetalleRegistro, props());
    expect(screen.queryByRole('heading', { name: /^Respaldos/ })).toBeNull();
  });

  it('a base without respaldos says so', () => {
    render(DetalleRegistro, props({ respaldos: [] }));
    expect(screen.getByRole('heading', { name: 'Respaldos' })).toBeTruthy();
    expect(screen.getByText('Esta base de datos no tiene respaldos registrados.')).toBeTruthy();
    expect(screen.queryAllByTestId('respaldo')).toHaveLength(0);
  });

  it('lists each respaldo with its data, and «No aplica» for what was not written', () => {
    render(
      DetalleRegistro,
      props({
        respaldos: [
          respaldo(1, {
            nombre: 'becas_diario',
            ubicacion: 'Servidor de respaldos',
            ruta: '/respaldos/becas',
            frecuencia: 'Diario',
            notas: 'A las 02:00 h.',
          }),
          respaldo(2),
        ],
      }),
    );
    expect(screen.getByRole('heading', { name: 'Respaldos (2)' })).toBeTruthy();
    const [primero, segundo] = screen.getAllByTestId('respaldo');
    expect(within(primero!).getByText('becas_diario')).toBeTruthy();
    expect(within(primero!).getByText('Servidor de respaldos')).toBeTruthy();
    expect(within(primero!).getByText('/respaldos/becas').className).toContain('font-mono');
    expect(within(primero!).getByText('Diario')).toBeTruthy();
    expect(within(primero!).getByText('A las 02:00 h.')).toBeTruthy();
    // a respaldo without a name is still listed, and what is empty says so
    expect(within(segundo!).getByText('Respaldo sin nombre')).toBeTruthy();
    expect(within(segundo!).getAllByText('No aplica')).toHaveLength(4);
  });

  it('are in the tab «Datos» and not in the others', () => {
    render(
      DetalleRegistro,
      props({ respaldos: [respaldo(1, { nombre: 'Uno' })], pestana: 'relaciones' }),
    );
    expect(screen.queryByRole('heading', { name: /^Respaldos/ })).toBeNull();
  });
});
