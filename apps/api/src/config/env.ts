// API environment variables: validated at startup. If one is missing or invalid, the API does not start.
export interface Env {
  DATABASE_URL: string;
  API_PORT: number;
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

  return { DATABASE_URL, API_PORT };
}
