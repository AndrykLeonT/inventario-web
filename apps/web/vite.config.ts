import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

// Minimal web of HT-13: it only serves the home page behind the proxy. HT-03 adds layout, Tailwind and components.
export default defineConfig({
  plugins: [
    sveltekit({
      compilerOptions: {
        // Runes mode in the whole project (except third-party libraries).
        runes: ({ filename }) =>
          filename.split(/[/\\]/).includes('node_modules') ? undefined : true,
      },
      // Own Node server (run with `node build`), behind the HTTPS proxy (D-88).
      adapter: adapter(),
    }),
  ],
  // vitest shares this configuration; the browser environment and component tests arrive in HT-03.
  test: {
    include: ['src/**/*.{spec,test}.ts'],
    passWithNoTests: true,
  },
});
