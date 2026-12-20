// Production builds of both apps into dist/react and dist/solid.
import { build } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
for (const fw of ['react', 'solid']) {
  await build({ configFile: path.join(root, `vite.${fw}.config.ts`), mode: 'production', logLevel: 'warn' });
  console.log(`built dist/${fw}`);
}
