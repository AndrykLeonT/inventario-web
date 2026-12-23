// The two connections of the .env, shared by the database scripts and the tests.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const repoRoot = new URL('../../../../', import.meta.url);

export interface Connection {
  /** PostgreSQL superuser: only to create the database and to run db/05. */
  adminUrl: URL;
  /** The application's app_api account (with the password that gets assigned to it). */
  appUrl: URL;
  appPassword: string;
}

function requireUrl(name: string): URL {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing variable ${name} (check the .env at the repository root; see .env.example).`,
    );
  }
  return new URL(value);
}

/** Reads the .env at the repository root (if it exists) and validates the two connection URLs. */
export function readConnection(): Connection {
  const envFile = fileURLToPath(new URL('.env', repoRoot));
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  const adminUrl = requireUrl('DB_ADMIN_URL');
  const appUrl = requireUrl('DATABASE_URL');
  const appPassword = decodeURIComponent(appUrl.password);

  if (decodeURIComponent(appUrl.username) !== 'app_api') {
    throw new Error('DATABASE_URL must use the app_api account.');
  }
  if (appPassword === '' || appPassword === 'cambiar') {
    throw new Error(
      'Set a real password for app_api in DATABASE_URL (it cannot be empty or "cambiar").',
    );
  }
  if (adminUrl.hostname !== appUrl.hostname || adminUrl.port !== appUrl.port) {
    throw new Error('DB_ADMIN_URL and DATABASE_URL must point to the same server.');
  }
  return { adminUrl, appUrl, appPassword };
}

/** URL for the same server and account, but pointing to another database. */
export function databaseUrl(url: URL, database: string): string {
  const copy = new URL(url);
  copy.pathname = `/${database}`;
  return copy.toString();
}
