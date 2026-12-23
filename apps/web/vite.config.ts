import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { svelteTesting } from '@testing-library/svelte/vite';
import { defineConfig } from 'vitest/config';
import { CSP_DIRECTIVES } from './src/lib/csp.ts';

export default defineConfig({
  plugins: [
    tailwindcss(),
    sveltekit({
      compilerOptions: {
        // Runes mode in the whole project (except third-party libraries).
        runes: ({ filename }) =>
          filename.split(/[/\\]/).includes('node_modules') ? undefined : true,
      },
      // Own Node server (run with `node build`), behind the HTTPS proxy (D-88).
      adapter: adapter(),
      // Content-Security-Policy with a nonce for the start-up script (HT-24).
      csp: { mode: 'auto', directives: CSP_DIRECTIVES },
    }),
    // Component tests (HT-03): loads Svelte for the browser and cleans up after each test.
    svelteTesting(),
  ],
  test: {
    include: ['src/**/*.{spec,test}.ts'],
    environment: 'jsdom',
    setupFiles: ['src/test-setup.ts'],
    passWithNoTests: true,
  },
});
