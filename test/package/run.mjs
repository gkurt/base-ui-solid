// Solid-only: no upstream counterpart (see ./README.md).
//
// Checks the published package the way an app consumes it. Packs the package (`pnpm pack`, which
// builds it), installs the tarball into a scratch app, then for each way of resolving it renders
// ./app on the server, hydrates that markup in Chromium and checks the result:
//
// - `compiled`: no Solid compiler anywhere. Node resolves the package's `node` build
//   (dist/server) and Vite bundles the client from its `browser` build (dist/esm), as for any
//   tooling that doesn't compile Solid.
// - `solid`: a Vite app with @solidjs/vite-plugin (`ssr: true`), built as SolidStart builds one.
//   The plugin resolves the `solid` condition (dist/source) and compiles it for the server and the
//   client.
// - `solid-dev`: the same app served by Vite's dev server, as in development.
//
// Usage: node test/package/run.mjs [--mode compiled|solid|solid-dev] [--keep]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, createServer } from 'vite';
import solid from '@solidjs/vite-plugin';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const onlyMode = args.includes('--mode') ? args[args.indexOf('--mode') + 1] : undefined;
const keep = args.includes('--keep');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

// --- install the packed package into a scratch app ----------------------------------------------

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'solidjs-base-ui-package-'));
const appDir = path.join(work, 'app');
const modules = path.join(appDir, 'node_modules');
fs.mkdirSync(modules, { recursive: true });

execFileSync('pnpm', ['pack', '--pack-destination', work], { cwd: root, stdio: 'ignore' });
const tarball = fs.readdirSync(work).find((file) => file.endsWith('.tgz'));
const installed = path.join(modules, ...pkg.name.split('/'));
fs.mkdirSync(installed, { recursive: true });
execFileSync('tar', ['-xzf', path.join(work, tarball), '-C', installed, '--strip-components', '1']);

// The package's peers and dependencies come from this repository's install.
for (const name of [...Object.keys(pkg.peerDependencies), ...Object.keys(pkg.dependencies)]) {
  const target = path.join(modules, ...name.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.symlinkSync(fs.realpathSync(path.join(root, 'node_modules', name)), target, 'dir');
}
// Declared as an app declares them: @solidjs/vite-plugin finds the packages to compile (those with a
// `solid` export condition) among the app's dependencies.
fs.writeFileSync(
  path.join(appDir, 'package.json'),
  JSON.stringify({
    type: 'module',
    private: true,
    dependencies: { [pkg.name]: pkg.version, ...pkg.peerDependencies },
  }),
);
fs.cpSync(path.join(root, 'test/package/app'), path.join(appDir, 'src'), { recursive: true });

// --- the two ways of resolving the package ------------------------------------------------------

const define = { 'process.env.NODE_ENV': JSON.stringify('development') };

/**
 * Bundles ./app/client.js with Vite (development builds of Solid, for its hydration warnings) and
 * checks which of the package's builds it took.
 */
async function buildClient(name, plugins, expectedBuild) {
  const outDir = path.join(work, `${name}-client`);
  await build({
    root: appDir,
    configFile: false,
    logLevel: 'warn',
    define,
    plugins,
    resolve: { conditions: ['development', 'browser'] },
    build: {
      outDir,
      emptyOutDir: true,
      minify: false,
      rolldownOptions: { input: path.join(appDir, 'src/client.js'), output: { entryFileNames: 'client.js' } },
    },
  });
  const file = path.join(outDir, 'client.js');
  const taken = new Set(fs.readFileSync(file, 'utf8').match(/(?<=\/dist\/)(source|esm|server)(?=\/)/g));
  assert(
    taken.size === 1 && taken.has(expectedBuild),
    `the client bundle took dist/${[...taken].join(', dist/')} (expected dist/${expectedBuild})`,
  );
  return file;
}

/** `compiled`: plain Node for the server, a Vite bundle without the Solid plugin for the client. */
async function compiledMode() {
  const rendered = JSON.parse(
    execFileSync(process.execPath, ['--conditions=development', 'src/render-node.mjs'], {
      cwd: appDir,
      encoding: 'utf8',
    }),
  );
  return { rendered, clientFile: await buildClient('compiled', [], 'esm'), close: async () => {} };
}

/**
 * `solid`: @solidjs/vite-plugin (`ssr: true`) compiles dist/source into a server bundle and a client
 * bundle, as a deployed SolidStart app is built.
 */
async function solidMode() {
  const outDir = path.join(appDir, 'dist-server');
  await build({
    root: appDir,
    configFile: false,
    logLevel: 'warn',
    define,
    plugins: [solid({ ssr: true })],
    build: {
      outDir,
      emptyOutDir: true,
      minify: false,
      ssr: path.join(appDir, 'src/render-node.mjs'),
      rolldownOptions: { output: { entryFileNames: 'render-node.mjs' } },
    },
  });
  const serverFile = path.join(outDir, 'render-node.mjs');
  const taken = new Set(fs.readFileSync(serverFile, 'utf8').match(/(?<=\/dist\/)(source|esm|server)(?=\/)/g));
  assert(
    taken.size === 1 && taken.has('source'),
    `the server bundle took dist/${[...taken].join(', dist/')} (expected dist/source)`,
  );
  const rendered = JSON.parse(
    execFileSync(process.execPath, ['--conditions=development', serverFile], { cwd: appDir, encoding: 'utf8' }),
  );
  const clientFile = await buildClient('solid', [solid({ ssr: true })], 'source');
  return { rendered, clientFile, close: async () => {} };
}

/**
 * `solid-dev`: the same through Vite's dev server, as `vite dev` (and SolidStart's dev mode) serves
 * the app: both sides compiled on request, with the plugin's HMR refresh pass.
 */
async function solidDevMode() {
  const vite = await createServer({
    root: appDir,
    configFile: false,
    logLevel: 'error',
    appType: 'custom',
    define,
    server: { middlewareMode: true, hmr: false, ws: false },
    plugins: [solid({ ssr: true })],
  });
  try {
    const rendered = (await vite.ssrLoadModule('/src/server.js')).render();
    const loaded = [...vite.moduleGraph.idToModuleMap.keys()].filter((id) => id.includes(`/node_modules/${pkg.name}/`));
    assert(
      loaded.length > 0 && loaded.every((id) => id.includes('/dist/source/')),
      `the server render took ${loaded.find((id) => !id.includes('/dist/source/')) ?? 'nothing'} (expected dist/source)`,
    );
    return { rendered, clientUrl: '/src/client.js', middlewares: vite.middlewares, close: () => vite.close() };
  } catch (error) {
    await vite.close();
    throw error;
  }
}

// The dev server's client can't open its HMR websocket here (it is turned off); that is all it
// reports when nothing else is wrong.
const isViteClientNoise = (text) =>
  /WebSocket|\[vite\] failed to connect|Failed to send error to Vite server/.test(text);

// --- the browser check --------------------------------------------------------------------------

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function check(mode, setup) {
  const { rendered, clientFile, clientUrl = '/client.js', middlewares, close } = await setup();
  assert(rendered.warnings.length === 0, `the server render warned:\n${rendered.warnings.join('\n')}`);

  const page = `<!doctype html><html><head>${rendered.hydrationScript}</head>
<body><div id="root">${rendered.html}</div></body></html>`;
  const app = http.createServer((req, res) => {
    if (req.url === '/') {
      res.setHeader('content-type', 'text/html');
      res.end(page);
    } else if (clientFile && req.url === '/client.js') {
      res.setHeader('content-type', 'text/javascript');
      fs.createReadStream(clientFile).pipe(res);
    } else if (middlewares) {
      middlewares(req, res);
    } else {
      res.statusCode = 404;
      res.end();
    }
  });
  await new Promise((resolve) => app.listen(0, resolve));
  const url = `http://localhost:${app.address().port}/`;

  const browser = await chromium.launch();
  const problems = [];
  try {
    const tab = await browser.newPage({ locale: 'de-DE' });
    tab.on('console', (message) => {
      if ((message.type() === 'error' || message.type() === 'warning') && !isViteClientNoise(message.text())) {
        problems.push(`console.${message.type()}: ${message.text()}`);
      }
    });
    tab.on('pageerror', (error) => {
      if (!isViteClientNoise(error.message)) {
        problems.push(`page error: ${error.message}`);
      }
    });
    await tab.goto(url);

    // Before hydration: the server markup alone.
    const before = await tab.evaluate(() => {
      const q = (id) => document.querySelector(`[data-testid="${id}"]`);
      return {
        indicatorWidth: q('indicator').style.getPropertyValue('--active-tab-width'),
        thumbLeft: getComputedStyle(q('thumb')).left,
        thumbVisibility: getComputedStyle(q('thumb')).visibility,
        names: [...document.querySelectorAll('[name="search"]')].map((el) => el.dataset.testid ?? ''),
        comboboxValue: q('combobox').getAttribute('value'),
        progressText: q('progress').getAttribute('aria-valuetext'),
      };
    });
    assert(before.indicatorWidth === '80px', `pre-hydration: the Tabs indicator width is "${before.indicatorWidth}"`);
    assert(before.thumbLeft === '30px', `pre-hydration: the edge-aligned Slider thumb is at ${before.thumbLeft}`);
    assert(
      JSON.stringify(before.names) === '["autocomplete"]',
      `pre-hydration: the controls named "search" are ${JSON.stringify(before.names)}`,
    );
    assert(before.comboboxValue === 'Banana', `pre-hydration: the Combobox input value is "${before.comboboxValue}"`);
    assert(before.progressText === '1,234.5', `pre-hydration: Progress reads "${before.progressText}"`);

    await tab.evaluate((src) => import(src), clientUrl);
    await tab.waitForFunction(() => document.querySelector('[data-testid="progress"]').getAttribute('aria-valuetext') !== '1,234.5');

    // After hydration: the same nodes, now live.
    const after = await tab.evaluate(async () => {
      const q = (id) => document.querySelector(`[data-testid="${id}"]`);
      const settle = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
      const result = {
        progressText: q('progress').getAttribute('aria-valuetext'),
        thumbVisibility: getComputedStyle(q('thumb')).visibility,
        scripts: document.querySelectorAll('#root script').length,
      };
      document.querySelector('[role="tab"]').click();
      q('checkbox').click();
      q('accordion-trigger').click();
      await settle();
      result.selectedTab = document.querySelector('[role="tab"][aria-selected="true"]').textContent;
      result.checked = q('checkbox').getAttribute('aria-checked');
      result.accordionOpen = q('accordion-trigger').getAttribute('aria-expanded');
      result.formData = [...new FormData(q('form')).entries()].map(([key, value]) => `${key}=${value}`);
      return result;
    });
    assert(problems.length === 0, `the browser reported:\n${problems.join('\n')}`);
    assert(after.progressText === '1.234,5', `after hydration: Progress reads "${after.progressText}" (expected de-DE)`);
    assert(after.thumbVisibility === 'visible', `after hydration: the Slider thumb is ${after.thumbVisibility}`);
    assert(after.scripts === 0, `after hydration: ${after.scripts} pre-hydration scripts are left`);
    assert(after.selectedTab === 'Tab A', `after hydration: clicking Tab A selected "${after.selectedTab}"`);
    assert(after.checked === 'true', `after hydration: the Checkbox is aria-checked="${after.checked}"`);
    assert(after.accordionOpen === 'true', `after hydration: the Accordion trigger is aria-expanded="${after.accordionOpen}"`);
    const formData = after.formData.join('&');
    assert(formData === 'search=&fruit=Banana&agree=on', `after hydration: the form submits "${formData}"`);
  } finally {
    await browser.close();
    app.close();
    await close();
  }
  console.log(`✓ ${mode}: renders on the server and hydrates`);
}

let failed = false;
try {
  for (const [mode, setup] of [
    ['compiled', compiledMode],
    ['solid', solidMode],
    ['solid-dev', solidDevMode],
  ]) {
    if (onlyMode && onlyMode !== mode) {
      continue;
    }
    try {
      await check(mode, setup);
    } catch (error) {
      failed = true;
      console.error(`✗ ${mode}: ${process.env.DEBUG ? error.stack : error.message}`);
    }
  }
} finally {
  if (keep) {
    console.log(`kept ${work}`);
  } else {
    fs.rmSync(work, { recursive: true, force: true });
  }
}
process.exit(failed ? 1 : 0);
