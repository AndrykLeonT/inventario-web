// Frame of the application (HT-03, HU-02): what each role sees in the menu and in the header.
import { menuFor, type Menu, type MenuItem, type Rol } from '@inventario/shared';
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import AppShell from './AppShell.svelte';
import Header from './Header.svelte';
import Sidebar from './Sidebar.svelte';

/** A menu with every item available, to test links without depending on which screens exist today. */
function available(rol: Rol): Menu {
  const menu = menuFor(rol);
  for (const section of menu.secciones) for (const item of section.items) item.disponible = true;
  return menu;
}
const items = (menu: Menu): MenuItem[] => menu.secciones.flatMap((s) => s.items);

describe('Sidebar', () => {
  it('programador: two items, and none of the inventory nor of the administration', () => {
    render(Sidebar, { menu: available('programador'), pathname: '/mis-solicitudes' });
    const nav = screen.getByRole('complementary', { name: 'Menú principal' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((a) => a.textContent?.trim()),
    ).toEqual(['Mis solicitudes', 'Nueva solicitud']);
    expect(screen.queryByText('Proyectos')).toBeNull();
    expect(screen.queryByText('Administración')).toBeNull();
  });

  it('DBA: the three groups, and Catálogos and Importar but not Usuarios', () => {
    render(Sidebar, { menu: available('trabajador'), pathname: '/' });
    for (const group of ['Solicitudes', 'Inventario', 'Administración']) {
      expect(screen.getByRole('button', { name: group })).toBeTruthy();
    }
    expect(screen.getByRole('link', { name: 'Catálogos' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Importar' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Usuarios' })).toBeNull();
  });

  it('administrador: also sees Usuarios and the general tray', () => {
    render(Sidebar, { menu: available('administrador'), pathname: '/' });
    expect(screen.getByRole('link', { name: 'Usuarios' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Todas las solicitudes' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Sin asignar' })).toBeTruthy();
  });

  it('marks only the item of the current screen with aria-current', () => {
    render(Sidebar, { menu: available('administrador'), pathname: '/solicitudes/asignadas' });
    const current = screen
      .getAllByRole('link')
      .filter((a) => a.getAttribute('aria-current') === 'page');
    expect(current.map((a) => a.textContent?.trim())).toEqual(['Asignadas a mí']);
  });

  it('an item without screen is shown but is not a link, and says so', () => {
    render(Sidebar, { menu: menuFor('trabajador'), pathname: '/' });
    expect(screen.getByRole('link', { name: 'Inicio' }).getAttribute('href')).toBe('/'); // it exists today
    const sinPantalla = screen.getByText('Importar');
    expect(sinPantalla.closest('a')).toBeNull();
    expect(sinPantalla.getAttribute('aria-disabled')).toBe('true');
    expect(sinPantalla.getAttribute('title')).toBe('Disponible próximamente');
    expect(screen.queryByRole('link', { name: 'Importar' })).toBeNull();
  });

  it('the groups can be folded and unfolded', async () => {
    render(Sidebar, { menu: available('trabajador'), pathname: '/' });
    const inventario = screen.getByRole('button', { name: 'Inventario' });
    expect(inventario.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('link', { name: 'Proyectos' })).toBeTruthy();

    await fireEvent.click(inventario);
    expect(inventario.getAttribute('aria-expanded')).toBe('false');
    // Folded, its links are still drawn (to animate them) but nobody can reach them
    // jsdom has no `inert` attribute to look for: Svelte sets the property
    const plegado = () => {
      const grupo = screen.getByRole('link', { name: 'Proyectos' }).closest('.anim-grupo-lista');
      return (grupo as HTMLElement & { inert?: boolean }).inert ? grupo : null;
    };
    expect(plegado()).not.toBeNull();
    const otro = screen.getByRole('link', { name: 'Catálogos' }).closest('.anim-grupo-lista');
    expect((otro as HTMLElement & { inert?: boolean }).inert).toBeFalsy(); // the others do not

    await fireEvent.click(inventario);
    expect(plegado()).toBeNull();
  });

  it('every available link of the menu leads to the route of its item', () => {
    const menu = available('administrador');
    render(Sidebar, { menu, pathname: '/' });
    for (const item of items(menu)) {
      expect(screen.getByRole('link', { name: item.etiqueta }).getAttribute('href')).toBe(
        item.ruta,
      );
    }
  });
});

describe('Header', () => {
  it('shows the name, the role of the interface (the DBA is "DBA") and the initials', () => {
    render(Header, { usuario: { nombre: 'Luis Mendoza', rol: 'trabajador' } });
    expect(screen.getByText('Luis Mendoza')).toBeTruthy();
    expect(screen.getByText('DBA')).toBeTruthy();
    expect(screen.getByText('LM')).toBeTruthy();
  });

  it('without a session it shows only the title and the logo, with no user and no sign out', () => {
    render(Header, { usuario: null });
    expect(screen.getByText('Inventario de servicios y solicitudes')).toBeTruthy();
    expect(
      screen.getByRole('img', { name: /Secretaría de Finanzas y Administración/ }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).toBeNull();
  });

  it('"Mi cuenta" is a link only when its screen exists', () => {
    const { unmount } = render(Header, { usuario: { nombre: 'Ana Torres', rol: 'programador' } });
    expect(screen.queryByRole('link', { name: /Ana Torres/ })).toBeNull();
    unmount();
    render(Header, {
      usuario: { nombre: 'Ana Torres', rol: 'programador' },
      cuentaHref: '/mi-cuenta',
    });
    expect(screen.getByRole('link', { name: /Ana Torres/ }).getAttribute('href')).toBe(
      '/mi-cuenta',
    );
  });

  it('"Cerrar sesión" is disabled until sign out exists, and calls it when it does', async () => {
    const usuario = { nombre: 'Ana Torres', rol: 'programador' } as const;
    const { unmount } = render(Header, { usuario });
    expect(
      (screen.getByRole('button', { name: 'Cerrar sesión' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    unmount();

    const onCerrarSesion = vi.fn();
    render(Header, { usuario, onCerrarSesion });
    await fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(onCerrarSesion).toHaveBeenCalledOnce();
  });
});

describe('AppShell', () => {
  const children = createRawSnippet(() => ({ render: () => '<p>Contenido de la pantalla</p>' }));

  it('without a user there is no menu, with one there is the menu of his role', () => {
    const { unmount } = render(AppShell, { usuario: null, pathname: '/', children });
    expect(screen.queryByRole('complementary', { name: 'Menú principal' })).toBeNull();
    expect(
      within(screen.getByRole('main', { name: 'Área de contenido' })).getByText(
        'Contenido de la pantalla',
      ),
    ).toBeTruthy();
    unmount();

    render(AppShell, {
      usuario: { nombre: 'Marta Ríos', rol: 'administrador' },
      pathname: '/',
      children,
    });
    expect(screen.getByRole('complementary', { name: 'Menú principal' })).toBeTruthy();
    expect(screen.getByText('Usuarios')).toBeTruthy();
  });
});
