// Access to the screens by URL (HU-02): what each role may enter, and that menu and zones agree.
import { describe, expect, it } from 'vitest';
import { ROLES, type Rol } from '../src/roles.js';
import { normalizarRuta, rutaPermitida, rutasDelMenu } from '../src/rutas.js';

describe('the menu and the zones agree', () => {
  it.each(ROLES)('%s may enter every screen of their own menu', (rol) => {
    for (const ruta of rutasDelMenu(rol)) expect(rutaPermitida(rol, ruta), ruta).toBe(true);
  });

  it.each(ROLES)('%s may not enter what only another role has in the menu', (rol) => {
    const own = new Set(rutasDelMenu(rol));
    for (const other of ROLES.filter((r) => r !== rol)) {
      // "/" is the Inicio of the department; the programador who enters it is sent to their screen.
      for (const ruta of rutasDelMenu(other).filter((r) => r !== '/' && !own.has(r))) {
        expect(rutaPermitida(rol, ruta), `${rol} -> ${ruta}`).toBe(false);
      }
    }
  });
});

describe('rutaPermitida', () => {
  const casos: [string, Rol, boolean][] = [
    ['/mis-solicitudes', 'programador', true],
    ['/mis-solicitudes', 'trabajador', false],
    ['/mis-solicitudes', 'administrador', false],
    ['/solicitudes/nueva', 'trabajador', false],
    ['/solicitudes/nueva', 'administrador', false],
    ['/solicitudes/nueva', 'programador', true],
    ['/inventario/ip', 'programador', false],
    ['/inventario/ip/15', 'trabajador', true],
    ['/inventario/servidores-virtuales/8', 'programador', false],
    ['/inventario/redes/1', 'administrador', true],
    ['/inventario/hosts-fisicos/3', 'trabajador', true],
    ['/administracion/catalogos', 'programador', false],
    ['/administracion/catalogos', 'trabajador', true],
    ['/administracion/importar', 'trabajador', true],
    ['/administracion/usuarios', 'trabajador', false],
    ['/administracion/usuarios', 'administrador', true],
    ['/solicitudes/sin-asignar', 'trabajador', false],
    ['/solicitudes/sin-asignar', 'administrador', true],
    ['/solicitudes', 'trabajador', false],
    ['/solicitudes', 'administrador', true],
    ['/solicitudes/asignadas', 'trabajador', true],
    ['/solicitudes/asignadas', 'programador', false],
    ['/mi-cuenta', 'programador', true],
    ['/mi-cuenta', 'trabajador', true],
    ['/mi-cuenta', 'administrador', true],
  ];
  it.each(casos)('%s for %s -> %s', (ruta, rol, esperado) => {
    expect(rutaPermitida(rol, ruta)).toBe(esperado);
  });

  it('the detail of a request is not restricted here (its data is protected by the API and the database)', () => {
    for (const rol of ROLES) expect(rutaPermitida(rol, '/solicitudes/123')).toBe(true);
  });

  it('a path with no zone is left to the router', () => {
    for (const rol of ROLES) expect(rutaPermitida(rol, '/no-existe')).toBe(true);
  });

  it('does not let a disguised address through', () => {
    for (const ruta of [
      '/administracion/%75suarios', // encoded letter
      '/Administracion/Usuarios', // upper case
      '/administracion/usuarios/', // trailing slash
      '//administracion//usuarios', // empty segments
      '/administracion/./usuarios',
      '/inventario/../administracion/usuarios',
      '/mis-solicitudes/../administracion/usuarios',
      '/administracion%2Fusuarios', // encoded slash
    ]) {
      expect(rutaPermitida('trabajador', ruta), ruta).toBe(false);
      expect(rutaPermitida('programador', ruta), ruta).toBe(false);
      expect(rutaPermitida('administrador', ruta), ruta).toBe(true);
    }
  });

  it('refuses a path that cannot be decoded', () => {
    for (const rol of ROLES) expect(rutaPermitida(rol, '/administracion/%E0%A4%A')).toBe(false);
  });
});

describe('normalizarRuta', () => {
  it('leaves the path as the router reads it', () => {
    expect(normalizarRuta('/')).toBe('/');
    expect(normalizarRuta('')).toBe('/');
    expect(normalizarRuta('/A/./b/../C/')).toBe('/a/c');
    expect(normalizarRuta('/../..')).toBe('/');
    expect(normalizarRuta('/%')).toBeNull();
  });
});
