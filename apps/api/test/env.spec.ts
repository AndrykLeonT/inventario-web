import { describe, expect, it } from 'vitest';
import { validateEnv } from '../src/config/env.js';

const VALID_URL = 'postgresql://app_api:secreto@localhost:5432/inventario';

describe('validateEnv', () => {
  it('accepts a valid configuration and defaults to port 3000', () => {
    expect(validateEnv({ DATABASE_URL: VALID_URL })).toEqual({
      DATABASE_URL: VALID_URL,
      API_PORT: 3000,
      LOG_FORMAT: 'json',
    });
  });

  it('accepts LOG_FORMAT json or text and rejects anything else', () => {
    expect(validateEnv({ DATABASE_URL: VALID_URL, LOG_FORMAT: 'text' }).LOG_FORMAT).toBe('text');
    expect(() => validateEnv({ DATABASE_URL: VALID_URL, LOG_FORMAT: 'xml' })).toThrow('LOG_FORMAT');
  });

  it('takes the port from API_PORT', () => {
    expect(validateEnv({ DATABASE_URL: VALID_URL, API_PORT: '4000' }).API_PORT).toBe(4000);
  });

  it('requires DATABASE_URL', () => {
    expect(() => validateEnv({})).toThrow('Missing environment variable DATABASE_URL');
  });

  it('rejects a URL that is not a PostgreSQL one', () => {
    expect(() => validateEnv({ DATABASE_URL: 'mysql://app_api:x@localhost/inventario' })).toThrow(
      'must start with postgresql://',
    );
  });

  it('rejects any account other than app_api (D-97)', () => {
    expect(() =>
      validateEnv({ DATABASE_URL: 'postgresql://postgres:x@localhost:5432/inventario' }),
    ).toThrow('must use the app_api account');
  });

  it.each(['0', '70000', 'abc', '30.5'])('rejects port %s', (port) => {
    expect(() => validateEnv({ DATABASE_URL: VALID_URL, API_PORT: port })).toThrow('API_PORT');
  });
});
