import { defineConfig } from 'vite';
import solid from '@solidjs/vite-plugin';

// Same settings as the port's own vite.config.ts, minus the test setup.
export default defineConfig(({ mode }) => ({
  root: 'solid',
  base: './',
  define: { 'process.env.NODE_ENV': JSON.stringify(mode === 'production' ? 'production' : 'development') },
  plugins: [solid()],
  resolve: { conditions: mode === 'production' ? ['browser'] : ['development', 'browser'] },
  build: { outDir: '../dist/solid', emptyOutDir: true, sourcemap: false },
  server: { port: 5302 },
}));
