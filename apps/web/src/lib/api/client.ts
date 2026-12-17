// HTTP client of the web for the API (HT-25). It turns every failure into an `ApiError` with a message in
// Spanish that can be shown as it is:
//  - the API answers with the single error of `@inventario/shared` -> its `code`, `message`, `fields`, `items`;
//  - the proxy or a crash answers something else (an HTML 502) -> a generic message by status;
//  - the server cannot be reached -> `network_error`.
import { isApiErrorBody, type ErrorCode, type ErrorItem } from '@inventario/shared';

/** Failures that are born in the browser and never come from the API. */
export type ClientErrorCode = 'network_error' | 'invalid_response';

export class ApiError extends Error {
  override readonly name = 'ApiError';

  constructor(
    readonly statusCode: number,
    readonly code: ErrorCode | ClientErrorCode,
    message: string,
    readonly details: {
      fields?: Record<string, string>;
      items?: ErrorItem[];
      errorId?: string;
    } = {},
  ) {
    super(message);
  }

  get fields(): Record<string, string> | undefined {
    return this.details.fields;
  }
  get items(): ErrorItem[] | undefined {
    return this.details.items;
  }
  /** Only for unexpected errors: the code that finds it in the log. */
  get errorId(): string | undefined {
    return this.details.errorId;
  }
}

const MESSAGES = {
  network: 'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.',
  unavailable: 'El servicio no está disponible. Inténtalo en un momento.',
  unexpected: 'Ocurrió un error inesperado.',
  unreadable: 'No se pudo completar la acción.',
} as const;

export interface ApiClientOptions {
  /** Where the API lives. In the browser it is the same domain (D-88): `/api`. */
  baseUrl?: string;
  /** Another `fetch`, such as the one SvelteKit gives to `load` functions. */
  fetch?: typeof fetch;
  /** Called when the session is not valid (401), before the error is thrown. HT-04 sends to the sign in. */
  onUnauthorized?: (error: ApiError) => void;
}

export interface ApiClient {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body?: unknown): Promise<T>;
  put<T>(path: string, body?: unknown): Promise<T>;
  patch<T>(path: string, body?: unknown): Promise<T>;
  delete<T>(path: string): Promise<T>;
}

/** The error for an answer that does not have the shape of the API (proxy, crash). */
function errorFromUnknownAnswer(status: number): ApiError {
  if (status === 502 || status === 503 || status === 504) {
    return new ApiError(status, 'unavailable', MESSAGES.unavailable);
  }
  if (status >= 500) return new ApiError(status, 'internal_error', MESSAGES.unexpected);
  return new ApiError(status, 'invalid_response', MESSAGES.unreadable);
}

export function createApiClient(options: ApiClientOptions = {}): ApiClient {
  const baseUrl = (options.baseUrl ?? '/api').replace(/\/+$/, '');

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const send = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
    let response: Response;
    try {
      response = await send(`${baseUrl}${path}`, {
        method,
        credentials: 'same-origin',
        headers: {
          accept: 'application/json',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      // The person (or the page) cancelled the request: that is not a failure to report.
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw new ApiError(0, 'network_error', MESSAGES.network);
    }

    if (response.ok) {
      if (response.status === 204) return undefined as T;
      try {
        return (await response.json()) as T;
      } catch {
        throw new ApiError(response.status, 'invalid_response', MESSAGES.unreadable);
      }
    }

    let failure: ApiError;
    const parsed: unknown = await response.json().catch(() => undefined);
    if (isApiErrorBody(parsed)) {
      failure = new ApiError(parsed.statusCode, parsed.code, parsed.message, {
        fields: parsed.fields,
        items: parsed.items,
        errorId: parsed.errorId,
      });
    } else {
      failure = errorFromUnknownAnswer(response.status);
    }
    if (failure.code === 'unauthorized') options.onUnauthorized?.(failure);
    throw failure;
  }

  return {
    get: (path) => request('GET', path),
    post: (path, body) => request('POST', path, body),
    put: (path, body) => request('PUT', path, body),
    patch: (path, body) => request('PATCH', path, body),
    delete: (path) => request('DELETE', path),
  };
}

// What to do when the session ended in the middle of a screen (401). Only the screens that need a session register
// it (HU-01); the sign in does not, because there a 401 is just wrong credentials.
let sessionEndedHandler: (() => void) | undefined;

/** Sets what happens on a 401 and returns how to undo it (for the layout that registers it when it is closed). */
export function onSessionEnded(handler: () => void): () => void {
  sessionEndedHandler = handler;
  return () => {
    if (sessionEndedHandler === handler) sessionEndedHandler = undefined;
  };
}

/** The client of the browser: same domain, `/api`. */
export const api = createApiClient({ onUnauthorized: () => sessionEndedHandler?.() });
