// Passwords (HT-04.1): argon2id through the real library, nothing mocked.
import { describe, expect, it } from 'vitest';
import { PasswordService } from '../src/auth/password.service.js';

const passwords = new PasswordService();

describe('PasswordService', () => {
  it('hashes with argon2id and the agreed parameters', async () => {
    const hash = await passwords.hash('Clave-segura-123');
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(hash).not.toContain('Clave-segura-123');
  });

  it('verifies the right password and rejects any other', async () => {
    const hash = await passwords.hash('Clave-segura-123');
    expect(await passwords.verify(hash, 'Clave-segura-123')).toBe(true);
    expect(await passwords.verify(hash, 'clave-segura-123')).toBe(false);
    expect(await passwords.verify(hash, '')).toBe(false);
  });

  it('gives a different hash every time (random salt), and both verify', async () => {
    const [a, b] = await Promise.all([passwords.hash('misma'), passwords.hash('misma')]);
    expect(a).not.toBe(b);
    expect(await passwords.verify(a, 'misma')).toBe(true);
    expect(await passwords.verify(b, 'misma')).toBe(true);
  });

  it('accepts accents, emoji and spaces', async () => {
    const password = 'contraseña con ñ y acentos áé 🔐';
    expect(await passwords.verify(await passwords.hash(password), password)).toBe(true);
  });

  it.each([
    '',
    'texto',
    '$argon2id$roto',
    '$2b$10$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ012',
  ])('a damaged or foreign hash (%j) is just false, never an error', async (stored) => {
    expect(await passwords.verify(stored, 'lo-que-sea')).toBe(false);
  });

  it('the placeholder of the seed (no usable password, HT-18) verifies nothing', async () => {
    // db/04_semilla.sql creates the administrator without a password that can be used; verify() must not
    // accept anything against that placeholder.
    expect(await passwords.verify('!sin-contrasena-definir-con-HT-18', 'admin')).toBe(false);
  });
});
