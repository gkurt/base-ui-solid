// Solid-only: no upstream counterpart.
//
// Records each exported component of a `*.fixtures.tsx` module, in its client build, with the
// module and export it came from (`globalThis.__ssrFixtureSources`), so `renderToString(Fixture, props)` (test/utils.ts) can ask the server
// renderer (./renderOnServer.ts) to render the same component with Solid's server build. Also
// registers that renderer as the `renderOnServer` vitest browser command.
import path from 'node:path';
import type { Plugin } from 'vite';
import type { BrowserCommand } from 'vitest/node';
import { closeServerRenderer, renderOnServer } from './renderOnServer.ts';

export function ssrFixturesPlugin(root: string): Plugin {
  return {
    name: 'solidjs-base-ui:ssr-fixtures',
    // After the Solid compiler: its refresh pass turns `export function X` into `export { X }`
    // with `X` the refresh-wrapped component, which is what importers get.
    enforce: 'post',
    transform(code, id) {
      const file = id.split('?')[0];
      if (!file.endsWith('.fixtures.tsx')) {
        return undefined;
      }
      const moduleId = `/${path.relative(root, file).split(path.sep).join('/')}`;
      const names = new Set<string>();
      for (const match of code.matchAll(/export\s+function\s+([A-Za-z_$][\w$]*)/g)) {
        names.add(match[1]);
      }
      for (const match of code.matchAll(/export\s*\{([^}]*)\}/g)) {
        for (const part of match[1].split(',')) {
          const name = part.trim().split(/\s+as\s+/)[0];
          if (/^[A-Za-z_$][\w$]*$/.test(name)) {
            names.add(name);
          }
        }
      }
      // A map, not a property: the refresh wrapper is a Proxy that rejects new properties.
      const tags = [
        'const __ssrFixtureSources = (globalThis.__ssrFixtureSources ??= new WeakMap());',
        ...[...names].map(
          (name) =>
            `__ssrFixtureSources.set(${name}, ${JSON.stringify({ moduleId, exportName: name })});`,
        ),
      ];
      return { code: `${code}\n${tags.join('\n')}\n`, map: null };
    },
    buildEnd() {
      return closeServerRenderer();
    },
  };
}

export const renderOnServerCommand: BrowserCommand<
  [moduleId: string, exportName: string, props?: Record<string, unknown>]
> = (_context, moduleId, exportName, props) => renderOnServer(moduleId, exportName, props);
