// Port of test/vite.shared.config.mjs
//
// Solid: `@vitejs/plugin-react` becomes the repo's Solid plugin. The `@base-ui/react` and
// `@base-ui/utils` workspace aliases become one `base-ui-solid` alias onto `src/` (the fixtures
// import `base-ui-solid/<component>` as upstream's import `@base-ui/react/<component>`). The `docs`
// and `./fonts` aliases are left out: this repo has no docs site (see test/e2e/index.css).
import * as path from 'path';
import { defineConfig } from 'vite';
import solid from '@solidjs/vite-plugin';

const mode = process.env.NODE_ENV || 'development';

export default defineConfig({
  mode,
  // Upstream's dev-only checks read process.env.NODE_ENV (as the repo's root vite.config.ts).
  define: { 'process.env.NODE_ENV': JSON.stringify(mode) },
  plugins: [solid()],
  resolve: {
    alias: {
      'base-ui-solid': path.join(process.cwd(), 'src'),
      stream: '',
      zlib: '',
    },
  },
  build: { outDir: 'build', chunkSizeWarningLimit: 9999 },
});
