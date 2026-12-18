import { describe, expect, it } from 'vitest';
import { handle } from './hooks.server.ts';

describe('handle', () => {
  it('the answers that it draws for a person are never kept in a cache', async () => {
    const event = { locals: {}, request: new Request('https://sitio.test/') };
    const response = await (handle as unknown as (input: unknown) => Promise<Response>)({
      event,
      resolve: async () => new Response('<html></html>'),
    });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });
});
