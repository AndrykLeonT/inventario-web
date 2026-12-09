import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'prisma/config';

// The variables live in the .env at the repository root (see .env.example).
const rootEnv = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    // `prisma generate` does not need to connect; `prisma db pull` (HT-16.1) does.
    url: process.env.DATABASE_URL ?? 'postgresql://app_api@localhost:5432/inventario',
  },
});
