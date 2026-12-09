import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

// Single lint configuration for the whole monorepo (HT-01).
// Svelte support is added in HT-03, when apps/web has real code.
export default defineConfig(
  globalIgnores([
    '**/node_modules/',
    '**/dist/',
    '**/build/',
    '**/.svelte-kit/',
    '**/coverage/',
    'db/',
    'docs/',
    'apps/api/src/generated/',
    '.claude/',
  ]),
  js.configs.recommended,
  tseslint.configs.recommended,
);
