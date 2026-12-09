// Runs the Prisma CLI pointing at a given database (HT-16).
//
// `prisma db pull` must connect as the PostgreSQL superuser: app_api has no privileges on the tables
// (D-97), so it cannot see them and introspection returns an empty schema. This is for development and
// tests only; in production the committed prisma/schema.prisma is all that is needed.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const apiDir = fileURLToPath(new URL('../../', import.meta.url));
const prismaBin = createRequire(import.meta.url).resolve('prisma/build/index.js');

export interface PrismaResult {
  status: number;
  stdout: string;
  stderr: string;
}

/**
 * Runs `prisma <args>` from apps/api with DATABASE_URL set to `databaseUrl`.
 * With `capture` the output is returned instead of printed (used to compare against schema.prisma).
 */
export function runPrisma(
  args: string[],
  databaseUrl: string,
  { capture = false }: { capture?: boolean } = {},
): PrismaResult {
  const result = spawnSync(process.execPath, [prismaBin, ...args], {
    cwd: apiDir,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    encoding: 'utf8',
    stdio: capture ? 'pipe' : 'inherit',
    // db pull on 32 tables is quick, but a hung connection must not block `pnpm verify` forever.
    timeout: 120_000,
  });
  if (result.error) throw result.error;
  return { status: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}
