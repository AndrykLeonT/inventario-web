import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.spec.ts'],
    // Creates the test database (inventario_pruebas) and runs db/05_pruebas.sql before any test.
    globalSetup: ['test/globalSetup.ts'],
    // All the tests share one database; running one file at a time avoids clashes between files.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 180_000,
  },
});
