import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

// Configuración única de lint para todo el monorepo (HT-01).
// El soporte de Svelte se agrega en HT-03, cuando exista código en apps/web.
export default defineConfig(
  globalIgnores([
    '**/node_modules/',
    '**/dist/',
    '**/build/',
    '**/.svelte-kit/',
    '**/coverage/',
    'db/',
    'docs/',
    '.claude/',
  ]),
  js.configs.recommended,
  tseslint.configs.recommended,
);
