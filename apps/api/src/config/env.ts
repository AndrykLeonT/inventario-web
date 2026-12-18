import type { LogFormat } from '../logging/logger.js';

// API environment variables: validated at startup. If one is missing or invalid, the API does not start.
export interface Env {
  DATABASE_URL: string;
  API_PORT: number;
  /** The origin of the site, such as https://inventario.example.com: the one that the API accepts writes from (HT-24). */
  PUBLIC_ORIGIN: string;
  /** json (production: one JSON object per line) or text (readable, development). */
  LOG_FORMAT: LogFormat;
}

function requirePostgresUrl(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Missing environment variable ${name}.`);
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} is not a valid URL.`);
  }
  if (url.protocol !== 'postgresql:' && url.protocol !== 'postgres:') {
    throw new Error(`${name} must start with postgresql://`);
  }
  return value;
}

/** `https://host[:port]`, normalized: no path, no trailing slash. Without it the API would not know whom to trust. */
function requireOrigin(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error('Missing environment variable PUBLIC_ORIGIN.');
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('PUBLIC_ORIGIN is not a valid URL.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('PUBLIC_ORIGIN must start with https:// (or http:// in development).');
  }
  if (url.pathname !== '/' || url.search !== '' || url.hash !== '' || url.username !== '') {
    throw new Error('PUBLIC_ORIGIN is only the origin: scheme, host and port, without a path.');
  }
  return url.origin;
}

export function validateEnv(config: Record<string, unknown>): Env {
  const DATABASE_URL = requirePostgresUrl(config.DATABASE_URL, 'DATABASE_URL');

  // D-97: the application only connects as app_api (no privileges of its own), never as a superuser.
  if (decodeURIComponent(new URL(DATABASE_URL).username) !== 'app_api') {
    throw new Error('DATABASE_URL must use the app_api account (D-97).');
  }

  const API_PORT = Number(config.API_PORT ?? 3000);
  if (!Number.isInteger(API_PORT) || API_PORT < 1 || API_PORT > 65535) {
    throw new Error('API_PORT must be a number between 1 and 65535.');
  }

  const LOG_FORMAT = String(config.LOG_FORMAT ?? 'json');
  if (LOG_FORMAT !== 'json' && LOG_FORMAT !== 'text') {
    throw new Error('LOG_FORMAT must be json or text.');
  }

  return { DATABASE_URL, API_PORT, PUBLIC_ORIGIN: requireOrigin(config.PUBLIC_ORIGIN), LOG_FORMAT };
}
