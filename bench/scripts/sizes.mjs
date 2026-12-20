// Minified + gzip/brotli size of each component (all of its parts) in both libraries, built the
// same way as the apps (vite production, tree-shaken), plus each framework runtime alone.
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
    runtime: `import { createRoot } from 'react-dom/client';\ncreateRoot(document.body).render(<div />);\n`,
    all: `import { createRoot } from 'react-dom/client';\nimport * as All from '@base-ui/react';\nconsole.log(All);\ncreateRoot(document.body).render(<div />);\n`,
    ...Object.fromEntries(COMPONENTS.map(([dir, name]) => [dir, `import { createRoot } from 'react-dom/client';\nimport { ${name} } from '@base-ui/react/${dir}';\nconsole.log(${name});\ncreateRoot(document.body).render(<div />);\n`])),
  },
  solid: {
    runtime: `import { render } from '@solidjs/web';\nrender(() => <div />, document.body);\n`,
    all: `import { render } from '@solidjs/web';\nimport * as All from '../../../src/index';\nconsole.log(All);\nrender(() => <div />, document.body);\n`,
    ...Object.fromEntries(COMPONENTS.map(([dir, name]) => [dir, `import { render } from '@solidjs/web';\nimport { ${name} } from '../../../src/${dir}';\nconsole.log(${name});\nrender(() => <div />, document.body);\n`])),
  },
};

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
      build: { write: false, minify: true, rolldownOptions: { input: entry } },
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
