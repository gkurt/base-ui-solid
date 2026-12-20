// Minified + gzip/brotli size of each component (all of its parts) in both libraries, built the
// same way as the apps (vite production, tree-shaken). The framework (React + ReactDOM, Solid) is
// left out as external: an app already ships it, so only the library's own code is counted. The
// library's other dependencies (Floating UI, @base-ui/utils, reselect, ...) are counted.
// Usage: node scripts/sizes.mjs [--out results/sizes.json]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import solid from '@solidjs/vite-plugin';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = path.join(root, '.size-tmp');
const out = path.resolve(root, process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : 'results/sizes.json');
const COMPONENTS = [
  ['button', 'Button'], ['checkbox', 'Checkbox'], ['switch', 'Switch'], ['slider', 'Slider'], ['number-field', 'NumberField'],
  ['tabs', 'Tabs'], ['accordion', 'Accordion'], ['dialog', 'Dialog'], ['popover', 'Popover'], ['tooltip', 'Tooltip'],
  ['menu', 'Menu'], ['select', 'Select'], ['combobox', 'Combobox'], ['field', 'Field'], ['form', 'Form'], ['toast', 'Toast'],
];

const entries = {
  react: {
    all: `import * as All from '@base-ui/react';\nconsole.log(All);\n`,
    ...Object.fromEntries(COMPONENTS.map(([dir, name]) => [dir, `import { ${name} } from '@base-ui/react/${dir}';\nconsole.log(${name});\n`])),
  },
  solid: {
    all: `import * as All from '../../../src/index';\nconsole.log(All);\n`,
    ...Object.fromEntries(COMPONENTS.map(([dir, name]) => [dir, `import { ${name} } from '../../../src/${dir}';\nconsole.log(${name});\n`])),
  },
};

// The framework, left out of every bundle.
const EXTERNAL = { react: /^(react|react-dom|scheduler)(\/|$)/, solid: /^(solid-js|@solidjs\/)/ };

const results = [];
for (const fw of ['react', 'solid']) {
  fs.mkdirSync(path.join(tmp, fw), { recursive: true });
  for (const [name, code] of Object.entries(entries[fw])) {
    const entry = path.join(tmp, fw, `${name}.tsx`);
    fs.writeFileSync(entry, code);
    const output = await build({
      configFile: false,
      root: path.join(tmp, fw),
      logLevel: 'silent',
      mode: 'production',
      define: fw === 'solid' ? { 'process.env.NODE_ENV': '"production"' } : undefined,
      resolve: fw === 'solid' ? { conditions: ['browser'] } : undefined,
      plugins: [fw === 'react' ? react() : solid()],
      build: { write: false, minify: true, rolldownOptions: { input: entry, external: (id) => EXTERNAL[fw].test(id) } },
    });
    const chunks = (Array.isArray(output) ? output : [output]).flatMap((o) => o.output).filter((c) => c.type === 'chunk');
    const code_ = chunks.map((c) => c.code).join('\n');
    const row = {
      framework: fw,
      name,
      min: Buffer.byteLength(code_),
      gzip: zlib.gzipSync(code_, { level: 9 }).length,
      brotli: zlib.brotliCompressSync(code_, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }).length,
    };
    results.push(row);
    console.log(`${fw.padEnd(6)} ${name.padEnd(14)} min ${(row.min / 1024).toFixed(1).padStart(6)} kB  gzip ${(row.gzip / 1024).toFixed(1).padStart(6)} kB  brotli ${(row.brotli / 1024).toFixed(1).padStart(6)} kB`);
  }
}
fs.rmSync(tmp, { recursive: true, force: true });
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(results, null, 1));
