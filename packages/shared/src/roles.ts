// Roles and navigation menu per role (HT-03, HU-02, D-71, D-75, D-87).
// The menu follows the screens "0.2 Estructura base" of the design (design/project/Base-*.dc.html). It lives here
// and not in the web so that the API can reuse the same rules when it validates routes (HU-02).

/** Values of the `rol_usuario` enum of the database. */
export const ROLES = ['programador', 'trabajador', 'administrador'] as const;
export type Rol = (typeof ROLES)[number];

/** What the interface shows for each role: the DBA is the "trabajador" of the database (D-72). */
export const ROL_ETIQUETA: Record<Rol, string> = {
  programador: 'Programador',
  trabajador: 'DBA',
  administrador: 'Administrador',
};

/** What each role can do, in one line: it goes under the role list of the form of users (HU-03, design Usr-Form). */
export const ROL_DESCRIPCION: Record<Rol, string> = {
  programador: 'Crea solicitudes y ve y edita solo las suyas.',
  trabajador: 'Consulta y edita el inventario y atiende las solicitudes que se le asignan.',
  administrador: 'Todo lo del DBA, más ver todas las solicitudes, asignarlas y gestionar usuarios.',
};

export type MenuIcono = 'inicio' | 'solicitudes' | 'nueva-solicitud';

export interface MenuItem {
  id: string;
  etiqueta: string;
  /** Route of the screen. Provisional until its story is built; the stories confirm them. */
  ruta: string;
  /** Only the items of the programador carry an icon (design 0.2). */
  icono?: MenuIcono;
  /**
   * false while the screen does not exist: the web shows the item disabled instead of leading to a 404.
   * Each story turns it on when it delivers its screen.
   */
  disponible: boolean;
}

export interface MenuSeccion {
  /** Heading of the group; the first section of the DBA and the administrador has none ("Inicio"). */
  titulo?: string;
  items: MenuItem[];
}

export interface Menu {
  /** The programador has a roomier menu with icons (design 0.2); the department's one is compact. */
  densidad: 'amplia' | 'compacta';
  secciones: MenuSeccion[];
}

const item = (
  id: string,
  etiqueta: string,
  ruta: string,
  extra: Partial<Pick<MenuItem, 'icono' | 'disponible'>> = {},
): MenuItem => ({ id, etiqueta, ruta, disponible: false, ...extra });

const inicio = item('inicio', 'Inicio', '/', { icono: 'inicio', disponible: true });

/** Items of the inventory, the same for the DBA and the administrador. */
const inventario: MenuSeccion = {
  titulo: 'Inventario',
  items: [
    item('panel', 'Panel de indicadores', '/inventario/panel', { disponible: true }),
    item('proyectos', 'Proyectos', '/inventario/proyectos', { disponible: true }),
    item('aplicaciones', 'Aplicaciones', '/inventario/aplicaciones', { disponible: true }),
    item('apis', 'APIs', '/inventario/apis', { disponible: true }),
    item('bases-de-datos', 'Bases de datos', '/inventario/bases-de-datos', { disponible: true }),
    item('servidores-virtuales', 'Servidores virtuales', '/inventario/servidores-virtuales', {
      disponible: true,
    }),
    item('hosts-fisicos', 'Hosts físicos', '/inventario/hosts-fisicos', { disponible: true }),
    item('ip', 'IP', '/inventario/ip', { disponible: true }),
    item('vlans', 'VLANs', '/inventario/vlans', { disponible: true }),
    item('redes', 'Redes', '/inventario/redes', { disponible: true }),
  ],
};

const solicitudesDba: MenuItem[] = [
  item('asignadas', 'Asignadas a mí', '/solicitudes/asignadas', { disponible: true }),
  item('en-curso', 'En curso y pendientes', '/solicitudes/en-curso', { disponible: true }),
  item('archivo', 'Archivo', '/solicitudes/archivo', { disponible: true }),
];

const MENUS: Record<Rol, Menu> = {
  programador: {
    densidad: 'amplia',
    secciones: [
      {
        items: [
          item('mis-solicitudes', 'Mis solicitudes', '/mis-solicitudes', {
            icono: 'solicitudes',
            disponible: true,
          }),
          item('nueva-solicitud', 'Nueva solicitud', '/solicitudes/nueva', {
            icono: 'nueva-solicitud',
            disponible: true,
          }),
        ],
      },
    ],
  },
  trabajador: {
    densidad: 'compacta',
    secciones: [
      { items: [inicio] },
      { titulo: 'Solicitudes', items: solicitudesDba },
      inventario,
      {
        titulo: 'Administración',
        items: [
          item('catalogos', 'Catálogos', '/administracion/catalogos', { disponible: true }),
          item('importar', 'Importar', '/administracion/importar'),
        ],
      },
    ],
  },
  administrador: {
    densidad: 'compacta',
    secciones: [
      { items: [inicio] },
      {
        titulo: 'Solicitudes',
        items: [
          item('sin-asignar', 'Sin asignar', '/solicitudes/sin-asignar', { disponible: true }),
          item('todas', 'Todas las solicitudes', '/solicitudes', { disponible: true }),
          ...solicitudesDba,
        ],
      },
      inventario,
      {
        titulo: 'Administración',
        items: [
          item('catalogos', 'Catálogos', '/administracion/catalogos', { disponible: true }),
          item('usuarios', 'Usuarios', '/administracion/usuarios', { disponible: true }),
          item('importar', 'Importar', '/administracion/importar'),
        ],
      },
    ],
  },
};

/** The screen each role lands on after signing in (HU-02): the programador, their requests; the department, Inicio. */
export function inicioPara(rol: Rol): string {
  return rol === 'programador' ? '/mis-solicitudes' : '/';
}

/** The menu of a role. The result is a copy: whoever receives it cannot change the rules. */
export function menuFor(rol: Rol): Menu {
  const menu = MENUS[rol];
  return {
    densidad: menu.densidad,
    secciones: menu.secciones.map((seccion) => ({
      ...seccion,
      items: seccion.items.map((item) => ({ ...item })),
    })),
  };
}

/** Every item of a menu, in display order. */
export function menuItems(menu: Menu): MenuItem[] {
  return menu.secciones.flatMap((seccion) => seccion.items);
}

/**
 * The item that corresponds to the current path: the one with the most specific route that is the path or one of
 * its parents (so "/solicitudes" "Todas" is not marked when the path is "/solicitudes/asignadas"). Only
 * available items count: a disabled one is never "the current screen".
 */
export function activeItem(menu: Menu, pathname: string): MenuItem | undefined {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  let best: MenuItem | undefined;
  for (const candidate of menuItems(menu)) {
    if (!candidate.disponible) continue;
    const matches =
      candidate.ruta === '/'
        ? path === '/'
        : path === candidate.ruta || path.startsWith(`${candidate.ruta}/`);
    if (matches && (!best || candidate.ruta.length > best.ruta.length)) best = candidate;
  }
  return best;
}
