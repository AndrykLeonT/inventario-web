import { describe, expect, it, vi } from 'vitest';
import { ApiError, api, createApiClient, onSessionEnded } from './client.ts';

/** A `fetch` that answers what the test says. */
function answering(status: number, body?: unknown, raw?: string): typeof fetch {
  return vi.fn(
    async () =>
      new Response(raw ?? (body === undefined ? null : JSON.stringify(body)), {
        status,
        headers: { 'content-type': raw === undefined ? 'application/json' : 'text/html' },
      }),
  ) as unknown as typeof fetch;
}

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

describe('api client', () => {
  it('sends JSON to /api and returns the answer', async () => {
    const fetchMock = answering(200, { id: 7 });
    const client = createApiClient({ fetch: fetchMock });
    await expect(client.post('/solicitudes', { numOficio: 'OF-1' })).resolves.toEqual({ id: 7 });
    const [url, init] = vi.mocked(fetchMock).mock.calls[0]!;
    expect(url).toBe('/api/solicitudes');
    expect(init).toMatchObject({
      method: 'POST',
      credentials: 'same-origin',
      body: '{"numOficio":"OF-1"}',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
    });
  });

  it('a GET carries no body nor content type', async () => {
    const fetchMock = answering(200, []);
    await createApiClient({ fetch: fetchMock }).get('/health');
    const init = vi.mocked(fetchMock).mock.calls[0]![1]!;
    expect(init.body).toBeUndefined();
    expect(init.headers).not.toHaveProperty('content-type');
  });

  it('accepts another base URL and a trailing slash', async () => {
    const fetchMock = answering(200, {});
    await createApiClient({ baseUrl: 'http://api:3000/api/', fetch: fetchMock }).get('/health');
    expect(vi.mocked(fetchMock).mock.calls[0]![0]).toBe('http://api:3000/api/health');
  });

  it('204 returns nothing', async () => {
    await expect(
      createApiClient({ fetch: answering(204) }).delete('/x/1'),
    ).resolves.toBeUndefined();
  });

  it('the error of the API keeps its code, message, items and fields', async () => {
    const client = createApiClient({
      fetch: answering(409, {
        statusCode: 409,
        code: 'dependientes_vigentes',
        message: 'No se puede eliminar el proyecto: tiene servicios vigentes',
        items: [{ label: 'Portal de becas', detail: 'Aplicación' }],
        fields: { nombre: 'Ya existe.' },
      }),
    });
    const error = await failure(client.delete('/proyectos/3'));
    expect(error).toMatchObject({
      statusCode: 409,
      code: 'dependientes_vigentes',
      message: 'No se puede eliminar el proyecto: tiene servicios vigentes',
    });
    expect(error.items).toEqual([{ label: 'Portal de becas', detail: 'Aplicación' }]);
    expect(error.fields).toEqual({ nombre: 'Ya existe.' });
  });

  it('an unexpected error brings its errorId', async () => {
    const client = createApiClient({
      fetch: answering(500, {
        statusCode: 500,
        code: 'internal_error',
        message: 'Ocurrió un error inesperado.',
        errorId: 'abc',
      }),
    });
    expect((await failure(client.get('/x'))).errorId).toBe('abc');
  });

  it('the HTML of a proxy 502 is "not available", not a crash of the screen', async () => {
    const error = await failure(
      createApiClient({ fetch: answering(502, undefined, '<html>Bad Gateway</html>') }).get('/x'),
    );
    expect(error).toMatchObject({ statusCode: 502, code: 'unavailable' });
    expect(error.message).toBe('El servicio no está disponible. Inténtalo en un momento.');
  });

  it('a 500 without the shape of the API is a generic unexpected error', async () => {
    const error = await failure(
      createApiClient({ fetch: answering(500, undefined, 'boom') }).get('/x'),
    );
    expect(error).toMatchObject({
      code: 'internal_error',
      message: 'Ocurrió un error inesperado.',
    });
  });

  it('a 4xx without the shape of the API has a generic message and never the English one', async () => {
    const error = await failure(
      createApiClient({
        fetch: answering(404, {
          statusCode: 404,
          message: 'Cannot GET /api/x',
          error: 'Not Found',
        }),
      }).get('/x'),
    );
    expect(error).toMatchObject({
      statusCode: 404,
      code: 'invalid_response',
      message: 'No se pudo completar la acción.',
    });
  });

  it('a success that is not JSON is an invalid response', async () => {
    const error = await failure(
      createApiClient({ fetch: answering(200, undefined, 'hola') }).get('/x'),
    );
    expect(error.code).toBe('invalid_response');
  });

  it('no connection: network_error with a message in Spanish', async () => {
    const down = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    const error = await failure(createApiClient({ fetch: down }).get('/x'));
    expect(error).toMatchObject({ statusCode: 0, code: 'network_error' });
    expect(error.message).toBe(
      'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.',
    );
  });

  it('a cancelled request is not reported as a network failure', async () => {
    const aborted = vi.fn(async () => {
      throw new DOMException('cancelled', 'AbortError');
    }) as unknown as typeof fetch;
    await expect(createApiClient({ fetch: aborted }).get('/x')).rejects.toMatchObject({
      name: 'AbortError',
    });
  });

  it('a 401 calls the hook before throwing, and other errors do not', async () => {
    const onUnauthorized = vi.fn();
    const unauthorized = answering(401, {
      statusCode: 401,
      code: 'unauthorized',
      message: 'Tu sesión expiró.',
    });
    await failure(createApiClient({ fetch: unauthorized, onUnauthorized }).get('/x'));
    expect(onUnauthorized).toHaveBeenCalledOnce();
    expect(onUnauthorized.mock.calls[0]![0]).toMatchObject({ code: 'unauthorized' });

    onUnauthorized.mockClear();
    await failure(
      createApiClient({
        fetch: answering(403, { statusCode: 403, code: 'forbidden', message: 'x' }),
        onUnauthorized,
      }).get('/x'),
    );
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});

describe('onSessionEnded', () => {
  it('a 401 of the browser client runs the handler of the screen; undoing it stops it', async () => {
    const handler = vi.fn();
    const undo = onSessionEnded(handler);
    vi.stubGlobal('fetch', answering(401, { statusCode: 401, code: 'unauthorized', message: 'x' }));
    try {
      await failure(api.get('/solicitudes'));
      expect(handler).toHaveBeenCalledTimes(1);
      undo();
      await failure(api.get('/solicitudes'));
      expect(handler).toHaveBeenCalledTimes(1);
    } finally {
      undo();
      vi.unstubAllGlobals();
    }
  });

  it('without a handler (the sign in) a 401 is only an error', async () => {
    vi.stubGlobal(
      'fetch',
      answering(401, { statusCode: 401, code: 'unauthorized', message: 'Incorrectos' }),
    );
    try {
      expect((await failure(api.post('/auth/login', {}))).message).toBe('Incorrectos');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
