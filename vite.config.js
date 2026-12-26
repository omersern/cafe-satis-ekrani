import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 1430,
    strictPort: true,
  },
  envPrefix: ['VITE_', 'CAFE_CLOUD_'],
  build: {
    target: 'es2020',
  },
});
