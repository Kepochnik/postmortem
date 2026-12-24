import { defineConfig } from 'vite';

export default defineConfig({
  root: 'web',
  // the pictures of web/src/art stay files of their own, however small
  build: { outDir: 'dist', emptyOutDir: true, assetsInlineLimit: (file) => (file.includes('/art/') ? false : undefined) },
  server: { port: 5174, proxy: { '/api': 'http://localhost:8790', '/auth': 'http://localhost:8790' } },
});
