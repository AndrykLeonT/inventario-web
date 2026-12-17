// Which role may enter which screen by URL (HU-02, D-71, D-75, D-87). The menu only shows each role what is its own;
// this is what stops someone who types the address by hand. It lives here so that the web and the API apply the same
// rules. The data of each screen is protected again by the API and the database (D-97): this only decides the screen.
import { ROLES, menuFor, menuItems, type Rol } from './roles.js';

interface Zona {
  /** Start of the path, in lower case. It covers the path itself and everything under it. */
  prefijo: string;
  /** Only the path itself, not what is under it (the "Todas las solicitudes" tray is `/solicitudes`). */
  exacto?: true;
  roles: readonly Rol[];
}

const PROGRAMADOR: readonly Rol[] = ['programador'];
const DEPARTAMENTO: readonly Rol[] = ['trabajador', 'administrador'];
const ADMINISTRADOR: readonly Rol[] = ['administrador'];

// The most specific zone wins (`/administracion/usuarios` over `/administracion`). A path with no zone is not
// restricted here: the router answers 404 if it does not exist, and the screen that does exist (for example the
// detail of a request, whose URL H6 and H7 decide) protects its own data.
const ZONAS: readonly Zona[] = [
  // Only the programador creates requests (matriz de reglas-de-negocio.md).
  { prefijo: '/mis-solicitudes', roles: PROGRAMADOR },
  { prefijo: '/solicitudes/nueva', roles: PROGRAMADOR },
  // The department.
  { prefijo: '/inventario', roles: DEPARTAMENTO },
  { prefijo: '/administracion', roles: DEPARTAMENTO },
  { prefijo: '/solicitudes/asignadas', roles: DEPARTAMENTO },
  { prefijo: '/solicitudes/en-curso', roles: DEPARTAMENTO },
  { prefijo: '/solicitudes/archivo', roles: DEPARTAMENTO },
  // Only the administrador.
  { prefijo: '/administracion/usuarios', roles: ADMINISTRADOR },
  { prefijo: '/solicitudes/sin-asignar', roles: ADMINISTRADOR },
  { prefijo: '/solicitudes', exacto: true, roles: ADMINISTRADOR },
  // Everyone who signed in (HU-04).
  { prefijo: '/mi-cuenta', roles: ROLES },
];

/**
 * The path as the router will read it: decoded, without `.` or `..`, empty segments or a trailing slash, in lower
 * case. null if it cannot be decoded: whoever sends that gets no answer from a zone (see `rutaPermitida`).
 */
export function normalizarRuta(pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const segments: string[] = [];
  for (const segment of decoded.toLowerCase().split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') segments.pop();
    else segments.push(segment);
  }
  return `/${segments.join('/')}`;
}

/** The zone that governs a normalized path, if any. */
function zonaDe(ruta: string): Zona | undefined {
  let best: Zona | undefined;
  for (const zona of ZONAS) {
    const covers = zona.exacto
      ? ruta === zona.prefijo
      : ruta === zona.prefijo || ruta.startsWith(`${zona.prefijo}/`);
    if (covers && (!best || zona.prefijo.length > best.prefijo.length)) best = zona;
  }
  return best;
}

/** Whether `rol` may enter the screen of `pathname`. A path that cannot be read is refused. */
export function rutaPermitida(rol: Rol, pathname: string): boolean {
  const ruta = normalizarRuta(pathname);
  if (ruta === null) return false;
  const zona = zonaDe(ruta);
  return zona === undefined || zona.roles.includes(rol);
}

/** The routes of the menu of a role, for the tests that keep menu and zones in agreement. */
export function rutasDelMenu(rol: Rol): string[] {
  return menuItems(menuFor(rol)).map((item) => item.ruta);
}
