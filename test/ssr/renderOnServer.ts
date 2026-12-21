// Solid-only: no upstream counterpart. Runs in Node (a vitest browser command, or imported directly
// by jsdom tests).
//
// Upstream's `renderToString` (from `@mui/internal-test-utils`) renders the test's own JSX with
// `react-dom/server`. Solid compiles JSX differently for the server, so the components a test
// server-renders live in `*.fixtures.tsx` modules, which a separate Vite server loads with Solid's
// server build.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, type ViteDevServer } from 'vite';
import solid from '@solidjs/vite-plugin';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

let serverPromise: Promise<ViteDevServer> | undefined;

function getServer() {
  serverPromise ??= createServer({
    root,
    configFile: false,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    define: { 'process.env.NODE_ENV': JSON.stringify('test') },
    plugins: [solid({ ssr: true })],
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  return serverPromise;
}

export interface ServerRenderResult {
  html: string;
  /** The body of Solid's hydration bootstrap script, which a hydrating page runs first. */
  hydrationScript: string;
  /** Warnings logged while rendering (e.g. Solid's `SERVER_WRITE` diagnostic). */
  warnings: string[];
}

/**
 * Renders `exportName` of `moduleId` (a path from the repository root, e.g.
 * `/src/tabs/indicator/TabsIndicator.fixtures.tsx`) with Solid's server build.
 */
export async function renderOnServer(
  moduleId: string,
  exportName: string,
  props: Record<string, unknown> = {},
): Promise<ServerRenderResult> {
  const server = await getServer();
  const [module, web, solidJs] = await Promise.all([
    server.ssrLoadModule(moduleId),
    server.ssrLoadModule('@solidjs/web'),
    server.ssrLoadModule('solid-js'),
  ]);
  const Component = module[exportName];
  if (typeof Component !== 'function') {
    throw new Error(`renderOnServer: ${moduleId} has no component export "${exportName}".`);
  }
  const warnings: string[] = [];
  const consoleWarn = console.warn;
  console.warn = (...parts: unknown[]) => {
    warnings.push(parts.map(String).join(' '));
  };
  let html: string;
  try {
    html = web.renderToString(() => solidJs.createComponent(Component, props));
  } finally {
    console.warn = consoleWarn;
  }
  const scriptTag: string = web.generateHydrationScript();
  const hydrationScript = scriptTag.slice(scriptTag.indexOf('>') + 1, scriptTag.lastIndexOf('</script>'));
  return { html, hydrationScript, warnings };
}

export async function closeServerRenderer() {
  const pending = serverPromise;
  serverPromise = undefined;
  if (pending) {
    await (await pending).close();
  }
}
