// Menu rules per role (HT-03, HU-02, D-71): what each role sees and which item is the current one.
import { describe, expect, it } from 'vitest';
import {
  ROLES,
  ROL_ETIQUETA,
  activeItem,
  inicioPara,
  menuFor,
  menuItems,
  type Menu,
  type Rol,
} from '../src/roles.js';

const labels = (rol: Rol) => menuItems(menuFor(rol)).map((i) => i.etiqueta);
const sectionTitles = (rol: Rol) => menuFor(rol).secciones.map((s) => s.titulo);

describe('menu per role', () => {
  it('the programador only sees "Mis solicitudes" and "Nueva solicitud" (Mi cuenta is in the header)', () => {
    expect(labels('programador')).toEqual(['Mis solicitudes', 'Nueva solicitud']);
    expect(menuFor('programador').densidad).toBe('amplia');
  });

  it('the DBA sees Solicitudes, Inventario and, in Administración, Catálogos and Importar but not Usuarios', () => {
    expect(sectionTitles('trabajador')).toEqual([
      undefined,
      'Solicitudes',
      'Inventario',
      'Administración',
    ]);
    const admin = menuFor('trabajador').secciones.find((s) => s.titulo === 'Administración')!;
    expect(admin.items.map((i) => i.etiqueta)).toEqual(['Catálogos', 'Importar']);
    expect(labels('trabajador')).not.toContain('Usuarios');
    expect(labels('trabajador')).not.toContain('Sin asignar');
    expect(labels('trabajador')).not.toContain('Todas las solicitudes');
  });

  it('the administrador sees what the DBA sees, plus the general tray and Usuarios', () => {
    const admin = labels('administrador');
    for (const label of labels('trabajador')) expect(admin).toContain(label);
    expect(admin).toEqual(
      expect.arrayContaining(['Sin asignar', 'Todas las solicitudes', 'Usuarios']),
    );
    const section = menuFor('administrador').secciones.find((s) => s.titulo === 'Administración')!;
    expect(section.items.map((i) => i.etiqueta)).toEqual(['Catálogos', 'Usuarios', 'Importar']);
  });

  it('the department sees the ten items of the inventory, in the order of the design', () => {
    for (const rol of ['trabajador', 'administrador'] as const) {
      const inventario = menuFor(rol).secciones.find((s) => s.titulo === 'Inventario')!;
      expect(inventario.items.map((i) => i.etiqueta)).toEqual([
        'Panel de indicadores',
        'Proyectos',
        'Aplicaciones',
        'APIs',
        'Bases de datos',
        'Servidores virtuales',
        'Hosts físicos',
        'IP',
        'VLANs',
        'Redes',
      ]);
    }
  });

  it('the programador sees nothing of the inventory nor of the administration', () => {
    const labelsProgramador = labels('programador');
    for (const forbidden of ['Proyectos', 'IP', 'Catálogos', 'Importar', 'Usuarios', 'Inicio']) {
      expect(labelsProgramador).not.toContain(forbidden);
    }
  });

  it('every item has a route that starts with "/" and ids are unique within a role', () => {
    for (const rol of ROLES) {
      const items = menuItems(menuFor(rol));
      expect(items.every((i) => i.ruta.startsWith('/'))).toBe(true);
      expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
      expect(new Set(items.map((i) => i.ruta)).size).toBe(items.length);
    }
  });

  it('only the screens that exist are available (the landing screens, the panel and the nine listings of the inventory, Catálogos and, for the administrator, Usuarios)', () => {
    // the listings of the inventory (HU-16.2), in the order of the menu
    // the panel of indicators (HU-37) goes first in the group
    const LISTADOS = [
      'panel',
      'proyectos',
      'aplicaciones',
      'apis',
      'bases-de-datos',
      'servidores-virtuales',
      'hosts-fisicos',
      'ip',
      'vlans',
      'redes',
    ];
    const expected: Record<string, string[]> = {
      programador: ['mis-solicitudes', 'nueva-solicitud'],
      trabajador: ['inicio', 'asignadas', 'en-curso', 'archivo', ...LISTADOS, 'catalogos'],
      administrador: [
        'inicio',
        'sin-asignar',
        'todas',
        'asignadas',
        'en-curso',
        'archivo',
        ...LISTADOS,
        'catalogos',
        'usuarios',
      ],
    };
    for (const rol of ROLES) {
      const available = menuItems(menuFor(rol)).filter((i) => i.disponible);
      expect(available.map((i) => i.id)).toEqual(expected[rol]);
    }
  });

  it('gives a copy: changing it does not change the rules', () => {
    const first = menuFor('programador');
    first.secciones[0].items.pop();
    expect(labels('programador')).toHaveLength(2);
  });

  it('labels the roles for the interface', () => {
    expect(ROL_ETIQUETA).toEqual({
      programador: 'Programador',
      trabajador: 'DBA',
      administrador: 'Administrador',
    });
  });
});

describe('activeItem', () => {
  /** A menu with every item available, to test the matching without depending on which screens exist. */
  const allAvailable = (rol: Rol): Menu => {
    const menu = menuFor(rol);
    for (const i of menuItems(menu)) i.disponible = true;
    return menu;
  };

  it('marks Inicio only on "/"', () => {
    const menu = allAvailable('trabajador');
    expect(activeItem(menu, '/')?.id).toBe('inicio');
    expect(activeItem(menu, '/inventario/ip')?.id).toBe('ip');
    expect(activeItem(menu, '/inventario/proyectos/7')?.id).toBe('proyectos');
  });

  it('takes the most specific route, not the first parent', () => {
    const menu = allAvailable('administrador');
    expect(activeItem(menu, '/solicitudes')?.id).toBe('todas');
    expect(activeItem(menu, '/solicitudes/asignadas')?.id).toBe('asignadas');
  });

  it('keeps the item marked on its detail and edit screens, with or without trailing slash', () => {
    const menu = allAvailable('trabajador');
    expect(activeItem(menu, '/inventario/proyectos/12')?.id).toBe('proyectos');
    expect(activeItem(menu, '/inventario/proyectos/12/editar')?.id).toBe('proyectos');
    expect(activeItem(menu, '/inventario/proyectos/')?.id).toBe('proyectos');
  });

  it('does not confuse a route with another that only shares its start', () => {
    const menu = allAvailable('trabajador');
    expect(activeItem(menu, '/inventario/ipx')).toBeUndefined();
    expect(activeItem(menu, '/inventario/ip-fantasma')).toBeUndefined();
  });

  it('never marks a disabled item and returns nothing for unknown paths', () => {
    const menu = menuFor('trabajador');
    expect(activeItem(menu, '/administracion/importar')).toBeUndefined();
    expect(activeItem(menu, '/no-existe')).toBeUndefined();
    // and the ones that exist are marked, also on their detail
    expect(activeItem(menu, '/inventario/ip')?.id).toBe('ip');
  });
});

describe('inicioPara', () => {
  it('the programador lands on their requests; the department on Inicio', () => {
    expect(inicioPara('programador')).toBe('/mis-solicitudes');
    expect(inicioPara('trabajador')).toBe('/');
    expect(inicioPara('administrador')).toBe('/');
  });

  it('lands on a screen that is in the menu of the role and is available', () => {
    for (const rol of ROLES) {
      const target = menuItems(menuFor(rol)).find((i) => i.ruta === inicioPara(rol));
      expect(target?.disponible, rol).toBe(true);
    }
  });
});
