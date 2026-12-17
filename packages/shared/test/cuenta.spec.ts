// The rules of the account (HU-04).
import { describe, expect, it } from 'vitest';
import {
  CONTRASENA_MAX,
  requisitosContrasena,
  validarContrasena,
  validarNombreUsuario,
} from '../src/cuenta.js';

describe('validarContrasena', () => {
  it('accepts 10 characters with a letter and a number', () => {
    expect(validarContrasena('abcdefghi1')).toBeNull();
    expect(validarContrasena('Contraseña-ñ-2026')).toBeNull(); // letters with accents count
  });

  it('says what is missing, one thing at a time', () => {
    expect(validarContrasena('abc123')).toContain('al menos 10 caracteres');
    expect(validarContrasena('abcdefghijkl')).toContain('al menos un número');
    expect(validarContrasena('1234567890')).toContain('al menos una letra');
    expect(validarContrasena('!!!!!!!!!!!!')).toContain('al menos una letra');
  });

  it('the maximum is the one of the login: a longer password could not log in', () => {
    expect(validarContrasena('a1'.repeat(CONTRASENA_MAX / 2))).toBeNull();
    expect(validarContrasena('a1'.repeat(CONTRASENA_MAX / 2) + 'x')).toContain('más de');
  });
});

describe('requisitosContrasena', () => {
  it('marks each requirement on its own, for the list that is checked while typing', () => {
    const marks = (p: string) =>
      Object.fromEntries(requisitosContrasena(p).map((r) => [r.id, r.cumple]));
    expect(marks('')).toEqual({ longitud: false, letra: false, numero: false });
    expect(marks('abcdefghijk')).toEqual({ longitud: true, letra: true, numero: false });
    expect(marks('12345')).toEqual({ longitud: false, letra: false, numero: true });
  });
});

describe('validarNombreUsuario', () => {
  it('accepts letters, numbers, dot, hyphen and underscore, from 3 to 50 characters', () => {
    for (const ok of ['lmendoza', 'ana.torres', 'dba_demo1', 'a-b', 'ABC', 'x'.repeat(50)]) {
      expect(validarNombreUsuario(ok), ok).toBeNull();
    }
  });

  it('refuses what does not fit', () => {
    expect(validarNombreUsuario('')).toContain('Escribe');
    expect(validarNombreUsuario('ab')).toContain('entre 3 y 50');
    expect(validarNombreUsuario('x'.repeat(51))).toContain('entre 3 y 50');
    for (const bad of ['ana torres', 'añadir', 'a@b.com', 'a/b', "o'neil", 'üser']) {
      expect(validarNombreUsuario(bad), bad).toContain('Solo puede tener');
    }
  });
});
