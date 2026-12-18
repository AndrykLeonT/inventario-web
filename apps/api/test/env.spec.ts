import { describe, expect, it } from 'vitest';
import { validateEnv } from '../src/config/env.js';

const VALID_URL = 'postgresql://app_api:secreto@localhost:5432/inventario';
const ORIGIN = 'https://inventario.localhost:9443';
const BASE = { DATABASE_URL: VALID_URL, PUBLIC_ORIGIN: ORIGIN };

describe('validateEnv', () => {
  it('accepts a valid configuration and defaults to port 3000', () => {
    expect(validateEnv(BASE)).toEqual({
      DATABASE_URL: VALID_URL,
      API_PORT: 3000,
      PUBLIC_ORIGIN: ORIGIN,
      LOG_FORMAT: 'json',
    });
  });

  it('accepts LOG_FORMAT json or text and rejects anything else', () => {
    expect(validateEnv({ ...BASE, LOG_FORMAT: 'text' }).LOG_FORMAT).toBe('text');
    expect(() => validateEnv({ ...BASE, LOG_FORMAT: 'xml' })).toThrow('LOG_FORMAT');
  });

  it('takes the port from API_PORT', () => {
    expect(validateEnv({ ...BASE, API_PORT: '4000' }).API_PORT).toBe(4000);
  });

  it('requires DATABASE_URL', () => {
    expect(() => validateEnv({})).toThrow('Missing environment variable DATABASE_URL');
  });

  it('rejects a URL that is not a PostgreSQL one', () => {
    expect(() =>
      validateEnv({ ...BASE, DATABASE_URL: 'mysql://app_api:x@localhost/inventario' }),
    ).toThrow('must start with postgresql://');
  });

  it('rejects any account other than app_api (D-97)', () => {
    expect(() =>
      validateEnv({ ...BASE, DATABASE_URL: 'postgresql://postgres:x@localhost:5432/inventario' }),
    ).toThrow('must use the app_api account');
  });

  it.each(['0', '70000', 'abc', '30.5'])('rejects port %s', (port) => {
    expect(() => validateEnv({ ...BASE, API_PORT: port })).toThrow('API_PORT');
  });

  describe('PUBLIC_ORIGIN (CSRF, HT-24)', () => {
    it('is required', () => {
      expect(() => validateEnv({ DATABASE_URL: VALID_URL })).toThrow(
        'Missing environment variable PUBLIC_ORIGIN',
      );
      expect(() => validateEnv({ ...BASE, PUBLIC_ORIGIN: '  ' })).toThrow('PUBLIC_ORIGIN');
    });

    it('is normalized to the origin: lowercase host, no trailing slash, no default port', () => {
      expect(
        validateEnv({ ...BASE, PUBLIC_ORIGIN: 'https://Inventario.Example.com/' }).PUBLIC_ORIGIN,
      ).toBe('https://inventario.example.com');
      expect(
        validateEnv({ ...BASE, PUBLIC_ORIGIN: 'https://inventario.example.com:443' }).PUBLIC_ORIGIN,
      ).toBe('https://inventario.example.com');
      expect(validateEnv({ ...BASE, PUBLIC_ORIGIN: 'http://localhost:5173' }).PUBLIC_ORIGIN).toBe(
        'http://localhost:5173',
      );
    });

    it.each([
      'no es una url',
      'ftp://inventario.example.com',
      'https://x.test/inventario',
      'https://x.test/?a=1',
      'https://usuario@x.test',
    ])('rejects %s', (value) => {
      expect(() => validateEnv({ ...BASE, PUBLIC_ORIGIN: value })).toThrow('PUBLIC_ORIGIN');
    });
  });
});
