// Solid-only: no upstream counterpart (see ./README.md).
//
// For every playground demo: renders it with Solid's server build, hydrates that markup in
// Chromium, and checks that
// - rendering and hydrating throw nothing and log no error or warning (Solid's hydration-key
//   misses, server-write diagnostics, ...);
// - once settled, the hydrated DOM equals the DOM a client-only render of the demo produces.
//   Solid skips attribute writes while hydrating, so a value the hydrating client computes
//   differently from the server would stay stale in the DOM.
//
// Usage: node test/ssr/run.mjs [--filter <demo file or title substring>] [--verbose]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import solid from '@solidjs/vite-plugin';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const filter = args.includes('--filter') ? args[args.indexOf('--filter') + 1] : undefined;
const verbose = args.includes('--verbose');
const demosDir = path.join(root, 'playground/demos');

const serverWrites = [];
const vite = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false },
  define: { 'process.env.NODE_ENV': JSON.stringify('development') },
  // `ssr: true` compiles server modules for the server and client modules as hydratable.
  plugins: [solid({ ssr: true }), reportEveryServerWrite()],
  optimizeDeps: { noDiscovery: true, include: [] },
});

const web = await vite.ssrLoadModule('@solidjs/web');
const solidJs = await vite.ssrLoadModule('solid-js');
// Solid reports a server write through `console.warn`; record which demo made it.
let currentDemo = '';
const consoleWarn = console.warn;
console.warn = (...parts) => {
  if (String(parts[0]).startsWith('[SERVER_WRITE]') && String(parts[0]).includes('Writing')) {
    serverWrites.push({ demo: currentDemo, where: serverStack(new Error().stack) });
    return;
  }
  if (!String(parts[0]).startsWith('[SERVER_WRITE]')) {
    consoleWarn(...parts);
  }
};

const app = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname !== '/') {
    vite.middlewares(req, res);
    return;
  }
  const file = url.searchParams.get('demo');
  const index = Number(url.searchParams.get('index'));
  let markup = '';
  if (url.searchParams.get('mode') === 'hydrate') {
    const demo = (await vite.ssrLoadModule(path.join(demosDir, file))).default[index];
    markup = web.renderToString(() => solidJs.createComponent(demo.render, {}));
  }
  res.setHeader('content-type', 'text/html');
  res.end(
    `<!doctype html><html><head><meta charset="utf-8">${web.generateHydrationScript()}</head>` +
      `<body><div id="root">${markup}</div>` +
      `<script type="module" src="/test/ssr/client.tsx${url.search}"></script></body></html>`,
  );
});
await new Promise((resolve) => {
  app.listen(0, resolve);
});
const origin = `http://localhost:${app.address().port}`;

const browser = await chromium.launch();
const failures = [];
let checked = 0;

for (const file of fs.readdirSync(demosDir).filter((name) => name.endsWith('.tsx')).sort()) {
  const demos = (await vite.ssrLoadModule(path.join(demosDir, file))).default;
  for (let index = 0; index < demos.length; index += 1) {
    const label = `${file} › ${demos[index].title}`;
    if (filter && !label.includes(filter)) {
      continue;
    }
    currentDemo = label;
    const query = `demo=${encodeURIComponent(file)}&index=${index}`;
    const writesBefore = serverWrites.length;
    const hydrated = await mount(`${origin}/?${query}&mode=hydrate`);
    const client = await mount(`${origin}/?${query}&mode=client`);
    const problems = [...hydrated.problems];
    for (const write of serverWrites.slice(writesBefore)) {
      problems.push(`server write: ${write.where}`);
    }
    if (!hydrated.serverMarkup) {
      problems.push('the server rendered no markup');
    }
    if (hydrated.dom !== client.dom) {
      problems.push(`hydrated DOM differs from a client render:\n${diff(hydrated.dom, client.dom)}`);
    }
    checked += 1;
    if (problems.length > 0) {
      failures.push({ label, problems });
      console.log(`✗ ${label}\n    ${problems.join('\n    ')}`);
    } else if (verbose) {
      console.log(`✓ ${label}`);
    }
  }
}

await browser.close();
app.close();
await vite.close();
console.warn = consoleWarn;

console.log(`\n${checked - failures.length}/${checked} demos render on the server and hydrate cleanly.`);
process.exitCode = failures.length > 0 ? 1 : 0;

async function mount(url) {
  const page = await browser.newPage();
  const problems = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      problems.push(`${message.type()}: ${firstLine(message.text())}`);
    }
  });
  page.on('pageerror', (error) => problems.push(`page error: ${firstLine(error.message)}`));
  // Images in the demos point at remote URLs; a failed load is not what this checks.
  await page.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());
  await page.goto(url);
  const serverMarkup = await page.evaluate(() => document.getElementById('root').innerHTML !== '');
  await page.waitForFunction(() => window.ssrCheck?.mounted || window.ssrCheck?.error, null, {
    timeout: 15000,
  });
  const error = await page.evaluate(() => window.ssrCheck.error);
  if (error) {
    problems.push(`mount threw: ${firstLine(error)}`);
  }
  // Let effects, `onSettled` callbacks and animation frames settle.
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 50)));
      }),
  );
  const dom = await page.evaluate(serializeRoot);
  await page.close();
  return {
    serverMarkup,
    dom,
    // Vite's HMR client finds no websocket (HMR is off) and images point at remote URLs: neither is
    // what this checks.
    problems: problems.filter(
      (problem) =>
        !/net::ERR_FAILED|Failed to load resource|WebSocket|\[vite\]|Vite server/.test(problem),
    ),
  };
}

// Runs in the page: the DOM under #root as indented lines, without hydration keys, with generated
// ids numbered in document order (a hydrated tree keeps the server's ids).
function serializeRoot() {
  const ids = new Map();
  const rootElement = document.getElementById('root');
  for (const element of rootElement.querySelectorAll('[id]')) {
    if (!ids.has(element.id) && !/^base-ui-/.test(element.id)) {
      ids.set(element.id, `#id${ids.size}`);
    }
  }
  // Generated ids (`base-ui-1` on the server, `base-ui-cl-0` in a client render) also appear inside
  // other values (`data-id="base-ui-1-viewport"`); other ids only as whole words.
  const generated = new Map();
  const replaceIds = (value) =>
    value
      .replace(/base-ui-(?:cl-)?[\dA-Za-z]+/g, (id) => {
        if (!generated.has(id)) {
          generated.set(id, `#gen${generated.size}`);
        }
        return generated.get(id);
      })
      .split(' ')
      .map((part) => ids.get(part) ?? part)
      .join(' ');
  const lines = [];
  // Adjacent text nodes are one run: the server writes them as one, a client render keeps them apart.
  let text = '';
  const flushText = (depth) => {
    const trimmed = text.replace(/\s+/g, ' ').trim();
    if (trimmed) {
      lines.push(`${'  '.repeat(depth)}"${trimmed}"`);
    }
    text = '';
  };
  const walk = (node, depth) => {
    const indent = '  '.repeat(depth);
    if (node.nodeType === Node.TEXT_NODE) {
      text += node.textContent;
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return;
    }
    flushText(depth);
    // Sorted before ids are numbered: the server and a client render set attributes in other orders.
    const attributes = Array.from(node.attributes)
      .sort((a, b) => (a.name < b.name ? -1 : 1))
      // The server writes a control's value and checked state as attributes; their live values are
      // compared below.
      .filter(
        (attribute) =>
          attribute.name !== '_hk' &&
          attribute.name !== 'data-hk' &&
          !(attribute.name === 'value' && 'value' in node && node.tagName !== 'BUTTON') &&
          !(attribute.name === 'checked' && node.tagName === 'INPUT'),
      )
      .map((attribute) => {
        let value = attribute.value;
        if (attribute.name === 'style' && node.style.length === 0) {
          // The server wrote declarations the browser drops (e.g. `-webkit-touch-callout`).
          return undefined;
        }
        if (attribute.name === 'style') {
          // The parsed declarations, so `border:0` (server) equals `border:0px` (client).
          value = Array.from(node.style)
            .map((property) => `${property}:${node.style.getPropertyValue(property)}`)
            .sort()
            .join(';');
        }
        return `${attribute.name}="${replaceIds(value)}"`;
      })
      .filter(Boolean)
      .sort();
    const tag = node.tagName.toLowerCase();
    lines.push(`${indent}<${tag}${attributes.length ? ` ${attributes.join(' ')}` : ''}>`);
    if (tag === 'input' || tag === 'textarea' || tag === 'select') {
      lines.push(`${indent}  value=${JSON.stringify(node.value)} checked=${node.checked}`);
    }
    for (const child of node.childNodes) {
      walk(child, depth + 1);
    }
    flushText(depth + 1);
  };
  for (const child of rootElement.childNodes) {
    walk(child, 0);
  }
  flushText(0);
  return lines.join('\n');
}

function diff(actual, expected) {
  const a = actual.split('\n');
  const b = expected.split('\n');
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) {
    start += 1;
  }
  const show = (lines) =>
    lines
      .slice(start, start + 3)
      .map((line) => line.trim())
      .join(' / ');
  return `      at line ${start + 1}\n      hydrated: ${show(a)}\n      client:   ${show(b)}`;
}

function firstLine(text) {
  return String(text).split('\n')[0].slice(0, 240);
}

function serverStack(stack) {
  return stack
    .split('\n')
    .filter((line) => line.includes('/src/'))
    .slice(0, 3)
    .map((line) => line.trim().replace(/^at /, '').replace(root, ''))
    .join(' ← ');
}

// Solid reports one server write per process; report every one, so each demo's are listed.
function reportEveryServerWrite() {
  return {
    name: 'ssr-check:report-every-server-write',
    enforce: 'pre',
    transform(code, id) {
      if (id.includes('solid-js/dist/server')) {
        return code.replace('if (warnedServerWrites.has(category)) return;', '');
      }
      return undefined;
    },
  };
}
