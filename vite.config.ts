import { defineConfig } from 'vitest/config';

// Relative base so the same build works on GitHub project pages
// (https://<user>.github.io/<repo>/) and at a domain root.
export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 5173 },
  preview: { host: '127.0.0.1', port: 4173 },
  build: {
    target: 'es2022',
    sourcemap: false,
    // Three.js and cannon-es are large single chunks.
    chunkSizeWarningLimit: 1500,
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
