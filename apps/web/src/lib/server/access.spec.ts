import { describe, expect, it } from 'vitest';
import type { UsuarioSesion } from '#lib/session.ts';
import { decidirAcceso } from './access.ts';

const programador: UsuarioSesion = { nombre: 'Ana Torres', rol: 'programador' };
const dba: UsuarioSesion = { nombre: 'Luis Mendoza', rol: 'trabajador' };
const admin: UsuarioSesion = { nombre: 'Marta Ríos', rol: 'administrador' };

describe('decidirAcceso', () => {
  it('turns a role away from a screen that is not theirs', () => {
    expect(decidirAcceso(programador, '/administracion/usuarios')).toBe('denegado');
    expect(decidirAcceso(programador, '/inventario/ip')).toBe('denegado'); // even if it does not exist yet
    expect(decidirAcceso(dba, '/administracion/usuarios')).toBe('denegado');
    expect(decidirAcceso(dba, '/mis-solicitudes')).toBe('denegado');
    expect(decidirAcceso(admin, '/solicitudes/nueva')).toBe('denegado');
  });

  it('lets a role into their own screens', () => {
    expect(decidirAcceso(programador, '/mis-solicitudes')).toBe('permitido');
    expect(decidirAcceso(dba, '/')).toBe('permitido');
    expect(decidirAcceso(dba, '/administracion/catalogos')).toBe('permitido');
    expect(decidirAcceso(admin, '/administracion/usuarios')).toBe('permitido');
  });

  it('is not fooled by a disguised address', () => {
    expect(decidirAcceso(dba, '/administracion/%75suarios')).toBe('denegado');
    expect(decidirAcceso(programador, '/mis-solicitudes/../administracion/usuarios')).toBe(
      'denegado',
    );
  });

  it('without a session it decides nothing: the layout sends to the sign in', () => {
    expect(decidirAcceso(undefined, '/administracion/usuarios')).toBe('permitido');
  });
});
