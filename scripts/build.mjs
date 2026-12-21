// Builds the published package into dist/ (no upstream counterpart: upstream builds with Babel
// per file, see packages/react/package.json `build`).
//
//   dist/source  JSX preserved, for the `solid` export condition: the app's Solid compiler
//                compiles it, as Solid libraries ship.
//   dist/esm     compiled with @solidjs/vite-plugin, for tooling without the Solid compiler.
//   dist/types   declarations (tsc -p tsconfig.build.json).
//
// Both JS builds keep one file per module (preserveModules), so subpath imports and
// `sideEffects: false` tree-shake as upstream's per-file output does. `process.env.NODE_ENV`
// checks are left for the app's bundler to replace, as upstream ships them.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import solid from '@solidjs/vite-plugin';

const root = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const src = path.join(root, 'src');
const dist = path.join(root, 'dist');

/** The package's entry points: `.` and one subpath per folder with an index.ts, as upstream. */
export function getEntries() {
  const entries = { index: path.join(src, 'index.ts') };
  for (const dirent of readdirSync(src, { withFileTypes: true })) {
    const file = path.join(src, dirent.name, 'index.ts');
    if (dirent.isDirectory() && existsSync(file)) {
      entries[`${dirent.name}/index`] = file;
    }
  }
  return entries;
}

const isExternal = (id) => !id.startsWith('.') && !id.startsWith('\0') && !path.isAbsolute(id);

async function buildJs(outDir, { compile }) {
  await build({
    configFile: false,
    root,
    logLevel: 'warn',
    plugins: compile ? [solid()] : [],
    // Without the Solid plugin, Rolldown strips the types itself and leaves JSX as written.
    oxc: compile ? undefined : false,
    build: {
      outDir: path.join(dist, outDir),
      emptyOutDir: true,
      minify: false,
      target: 'esnext',
      sourcemap: compile,
      copyPublicDir: false,
      lib: { entry: getEntries(), formats: ['es'] },
      rolldownOptions: {
        external: isExternal,
        ...(compile ? {} : { transform: { jsx: 'preserve' }, tsconfig: false }),
        output: {
          preserveModules: true,
          preserveModulesRoot: src,
          entryFileNames: (chunk) =>
            !compile && chunk.facadeModuleId?.endsWith('.tsx') ? '[name].jsx' : '[name].js',
        },
      },
    },
  });
}

// package.json `exports` must list exactly the entries built here.
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const exported = Object.keys(pkg.exports).filter((key) => key !== './package.json').sort();
const expected = Object.keys(getEntries())
  .map((name) => (name === 'index' ? '.' : `./${name.replace(/\/index$/, '')}`))
  .sort();
if (JSON.stringify(exported) !== JSON.stringify(expected)) {
  throw new Error(`package.json exports ${JSON.stringify(exported)} differ from the entries ${JSON.stringify(expected)}`);
}

rmSync(dist, { recursive: true, force: true });
await buildJs('source', { compile: false });
await buildJs('esm', { compile: true });
execFileSync(path.join(root, 'node_modules/.bin/tsc'), ['-p', 'tsconfig.build.json'], { cwd: root, stdio: 'inherit' });
