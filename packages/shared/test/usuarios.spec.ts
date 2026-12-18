import { describe, expect, it } from 'vitest';
import {
  NOMBRE_COMPLETO_MAX,
  ROL_DESCRIPCION,
  ROL_ETIQUETA,
  ROLES,
  esRol,
  validarNombreCompleto,
} from '../src/index.js';

describe('validarNombreCompleto', () => {
  it('accepts a normal name, with accents', () => {
    expect(validarNombreCompleto('María José Pérez')).toBeNull();
  });
  it('refuses an empty name or one of spaces', () => {
    expect(validarNombreCompleto('')).toMatch(/Escribe el nombre/);
    expect(validarNombreCompleto('   ')).toMatch(/Escribe el nombre/);
  });
  it('does not count the spaces around it, and has a maximum', () => {
    expect(validarNombreCompleto(` ${'a'.repeat(NOMBRE_COMPLETO_MAX)} `)).toBeNull();
    expect(validarNombreCompleto('a'.repeat(NOMBRE_COMPLETO_MAX + 1))).toMatch(/más de 150/);
  });
});

describe('roles in the form', () => {
  it('knows the roles of the database and nothing else', () => {
    for (const rol of ROLES) expect(esRol(rol)).toBe(true);
    for (const value of ['', 'admin', 'DBA', null, undefined, 3]) expect(esRol(value)).toBe(false);
  });
  it('explains each role and names it as the interface does', () => {
    for (const rol of ROLES) {
      expect(ROL_DESCRIPCION[rol].length).toBeGreaterThan(10);
      expect(ROL_ETIQUETA[rol]).toBeTruthy();
    }
  });
});
