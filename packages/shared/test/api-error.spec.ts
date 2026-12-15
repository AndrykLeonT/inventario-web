import { describe, expect, it } from 'vitest';
import { ERROR_CODES, isApiErrorBody } from '../src/api-error.js';

describe('isApiErrorBody', () => {
  it('accepts the shape of the API', () => {
    expect(
      isApiErrorBody({
        statusCode: 409,
        code: 'dependientes_vigentes',
        message: 'Tiene servicios.',
      }),
    ).toBe(true);
    expect(
      isApiErrorBody({
        statusCode: 409,
        code: 'dependientes_vigentes',
        message: 'x',
        items: [{ label: 'Portal', detail: 'Aplicación' }],
      }),
    ).toBe(true);
  });

  it.each([
    ['null', null],
    ['text', 'error'],
    ['the error of Nest', { statusCode: 404, message: 'Cannot GET /x', error: 'Not Found' }],
    ['unknown code', { statusCode: 400, code: 'otra_cosa', message: 'x' }],
    ['message that is not text', { statusCode: 400, code: 'forbidden', message: ['x'] }],
    ['status that is not a number', { statusCode: '403', code: 'forbidden', message: 'x' }],
  ])('rejects %s', (_name, value) => {
    expect(isApiErrorBody(value)).toBe(false);
  });

  it('has no repeated code', () => {
    expect(new Set(ERROR_CODES).size).toBe(ERROR_CODES.length);
  });
});
