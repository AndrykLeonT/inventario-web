// Checks that Prisma and the database agree (HT-16): prisma/schema.prisma is up to date with db/, and the
// generated client works with the pg adapter and a database role.
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { TEST_DATABASE, databaseUrl, readConnection } from '../scripts/lib/create-database.ts';
import { runPrisma } from '../scripts/lib/prisma-cli.ts';

const schemaFile = fileURLToPath(new URL('../prisma/schema.prisma', import.meta.url));

// Prisma re-aligns columns with spaces when it rewrites the file; only the content matters here.
const normalize = (text: string) =>
  text
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .trim();

describe('prisma/schema.prisma', () => {
  // `db pull` is run on a COPY of the committed schema: Prisma keeps manual edits (for example renamed
  // relation fields) when it re-introspects, so if the file is in sync the copy comes out identical.
  // (`db pull --print` ignores the existing file, so it would flag those manual renames as drift.)
  it('is up to date with the database (if this fails, run `pnpm db:pull` and commit the result)', () => {
    const { adminUrl } = readConnection();
    const dir = mkdtempSync(join(tmpdir(), 'inventario-schema-'));
    try {
      const copy = join(dir, 'schema.prisma');
      copyFileSync(schemaFile, copy);
      const pulled = runPrisma(
        ['db', 'pull', '--schema', copy],
        databaseUrl(adminUrl, TEST_DATABASE),
        {
          capture: true,
        },
      );
      expect(pulled.status, pulled.stderr || pulled.stdout).toBe(0);
      expect(normalize(readFileSync(copy, 'utf8'))).toBe(
        normalize(readFileSync(schemaFile, 'utf8')),
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('generated Prisma client', () => {
  const { appUrl } = readConnection();
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl(appUrl, TEST_DATABASE) }),
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('reads the catalogs seeded by db/04 inside a transaction that assumes a role', async () => {
    const total = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL ROLE rol_administrador`;
      return tx.tipo_componente.count();
    });
    expect(total).toBeGreaterThan(0);
  });

  it('app_api cannot read without assuming a role (D-97)', async () => {
    await expect(prisma.tipo_componente.count()).rejects.toThrow(/permission denied/i);
  });
});
