import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const SERVIDOR = `http://localhost:${process.env.PORT || 3300}`;

export default defineConfig({
  root: 'client',
  plugins: [react()],
  server: {
    host: true, // accesible desde los móviles de la red local
    port: 5173,
    proxy: {
      '/socket.io': { target: SERVIDOR, ws: true },
      '/api': SERVIDOR,
    },
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: ['es2020', 'safari15'],
  },
});
