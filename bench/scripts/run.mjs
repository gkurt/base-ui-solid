// Drives the production builds in dist/react and dist/solid with real (CDP) input in Chromium and
// records, per interaction:
//   - ms:     input event -> first painted frame showing the result (what INP measures)
//   - cpu:    main-thread task time spent on it, incl. trailing effects (CDP TaskDuration delta)
//   - script: JS time (ScriptDuration delta); layout: style recalc + layout time
// plus JS heap and DOM node counts after mount/unmount, and boot cost of each bundle.
//
// Usage: node scripts/run.mjs [--scenarios table,combobox,form,overlays] [--throttle 1,4]
//                             [--iterations 6] [--sessions 2] [--ballast 20]
//                             [--out results/latest.json]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
const SCENARIOS = (args.scenarios ?? 'micro,table,combobox,form,overlays').split(',');
const THROTTLES = (args.throttle ?? '1,4').split(',').map(Number);
const ITERATIONS = Number(args.iterations ?? 6);
const SESSIONS = Number(args.sessions ?? 2);
const OUT = path.resolve(root, args.out ?? 'results/latest.json');
// Retained app data held in both apps before measuring. The runner forces GC before each step,
// so mount time depends on how large the live heap is: a near-empty heap makes V8 collect more
// often during a mount. A fixed ballast puts both libraries at the same, app-like heap size.
// Heap readings have it subtracted.
const BALLAST_MB = Number(args.ballast ?? 20);
let heapOffsetMB = 0;
const PARAMS = { table: { n: 300 }, combobox: { n: 1000 }, form: { n: 12 }, overlays: {}, micro: { n: 300 } };
const MICRO = ['plain', 'button', 'checkbox', 'switch', 'progress', 'numberfield', 'tooltip', 'popover', 'menu', 'select'];

// --- static server ---------------------------------------------------------------------------
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  const file = path.join(root, 'dist', decodeURIComponent(new URL(req.url, 'http://x').pathname));
  fs.readFile(file.endsWith('/') ? path.join(file, 'index.html') : file, (err, data) => {
    if (err) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' }).end(data);
  });
});
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}`;

// --- measurement helpers ---------------------------------------------------------------------
async function metrics(cdp) {
  const { metrics: list } = await cdp.send('Performance.getMetrics');
  return Object.fromEntries(list.map((m) => [m.name, m.value]));
}

async function heap(cdp, page) {
  await page.evaluate(() => window.__bench.settle());
  for (let i = 0; i < 3; i += 1) await cdp.send('HeapProfiler.collectGarbage');
  const { usedSize } = await cdp.send('Runtime.getHeapUsage');
  const m = await metrics(cdp);
  return { heapMB: usedSize / 1048576 - heapOffsetMB, nodes: m.Nodes, listeners: m.JSEventListeners };
}

class Recorder {
  constructor(ctx) {
    this.ctx = ctx;
    this.samples = [];
  }
  /** arm: in-page function arming the measurement; act: node-side input. */
  async step(name, arm, act) {
    const { page, cdp, iteration } = this.ctx;
    const m0 = await metrics(cdp);
    await page.evaluate(arm);
    await act();
    const ms = await page.evaluate(() => window.__bench.result());
    await page.evaluate(() => window.__bench.settle());
    const m1 = await metrics(cdp);
    this.samples.push({
      ...this.ctx.labels,
      iteration,
      step: name,
      ms,
      cpu: (m1.TaskDuration - m0.TaskDuration) * 1000,
      script: (m1.ScriptDuration - m0.ScriptDuration) * 1000,
      layout: (m1.LayoutDuration - m0.LayoutDuration + m1.RecalcStyleDuration - m0.RecalcStyleDuration) * 1000,
    });
  }
  memory(name, value) {
    this.samples.push({ ...this.ctx.labels, iteration: this.ctx.iteration, step: name, ...value });
  }
}

async function mount(rec, scenario, done, params = PARAMS[scenario], name = 'mount') {
  await rec.step(name, `window.__bench.run(() => window.__bench.app.mount(${JSON.stringify(scenario)}, ${JSON.stringify(params)}), ${done})`, async () => {});
}
async function unmount(rec, done, name = 'unmount') {
  await rec.step(name, `window.__bench.run(() => window.__bench.app.unmount(), ${done})`, async () => {});
}

// --- scenario flows --------------------------------------------------------------------------
const flows = {
  // 300 instances of one component at a time: per-instance mount/unmount cost and memory.
  async micro(rec) {
    const { page, cdp } = rec.ctx;
    const n = PARAMS.micro.n;
    for (let c = 0; c < MICRO.length; c += 1) {
      const name = MICRO[c];
      const before = await heap(cdp, page);
      await mount(rec, 'micro', `() => document.querySelectorAll('[data-cell]').length === ${n}`, { n, c }, `mount ×${n}: ${name}`);
      const mounted = await heap(cdp, page);
      rec.memory(`memory:${name} ×${n} (added)`, { heapMB: mounted.heapMB - before.heapMB, nodes: mounted.nodes - before.nodes, listeners: mounted.listeners - before.listeners });
      await unmount(rec, `() => document.querySelectorAll('[data-cell]').length === 0`, `unmount ×${n}: ${name}`);
      const after = await heap(cdp, page);
      rec.memory(`memory:${name} ×${n} (retained after unmount)`, { heapMB: after.heapMB - before.heapMB, nodes: after.nodes - before.nodes, listeners: after.listeners - before.listeners });
    }
  },

  async table(rec) {
    const { page, cdp } = rec.ctx;
    const n = PARAMS.table.n;
    await mount(rec, 'table', `() => document.querySelectorAll('[data-row]').length === ${n}`);
    rec.memory('memory:mounted', await heap(cdp, page));

    await rec.step('select all', `window.__bench.arm('pointerdown', () => document.querySelectorAll('[data-row] .cb[data-checked]').length === ${n})`, () => page.click('.row.header .cb'));
    await rec.step('deselect all', `window.__bench.arm('pointerdown', () => document.querySelectorAll('[data-row] .cb[data-checked]').length === 0)`, () => page.click('.row.header .cb'));
    for (const k of [2, 4, 6]) {
      await rec.step('toggle row checkbox', `window.__bench.arm('pointerdown', () => document.querySelector('[data-row="${k}"] .cb').hasAttribute('data-checked'))`, () => page.click(`[data-row="${k}"] .cb`));
    }
    for (let i = 0; i < 3; i += 1) {
      const before = await page.textContent('[data-row="0"] .select-trigger');
      await rec.step('update every 10th row', `window.__bench.run(() => window.__bench.runOp('updateEvery10th'), () => document.querySelector('[data-row="0"] .select-trigger').textContent !== ${JSON.stringify(before)})`, async () => {});
    }
    for (const k of [2, 3, 4]) {
      await rec.step('open select', `window.__bench.arm('pointerdown', () => window.__bench.visible('[role=listbox] [role=option]') === 6)`, () => page.click(`[data-row="${k}"] .select-trigger`));
      await rec.step('close select', `window.__bench.arm('keydown', () => window.__bench.visible('[role=listbox]') === 0)`, () => page.keyboard.press('Escape'));
      await rec.step('open menu', `window.__bench.arm('pointerdown', () => window.__bench.visible('[role=menu] [role=menuitem]') === 4)`, () => page.click(`[data-row="${k}"] .icon-btn`));
      await rec.step('close menu', `window.__bench.arm('keydown', () => window.__bench.visible('[role=menu]') === 0)`, () => page.keyboard.press('Escape'));
    }
    for (const k of [2, 3, 4]) {
      const box = await page.locator(`[data-row="${k}"] .badge`).boundingBox();
      await page.mouse.move(1, 1);
      await rec.step('show tooltip (hover)', `window.__bench.arm('pointermove', () => window.__bench.visible('.tooltip') === 1, 3000)`, () => page.mouse.move(box.x + box.width / 2, box.y + box.height / 2));
      await rec.step('hide tooltip', `window.__bench.arm('pointermove', () => window.__bench.visible('.tooltip') === 0, 3000)`, () => page.mouse.move(1, 1));
    }
    for (const k of [2, 3, 4]) {
      const before = await page.inputValue(`[data-row="${k}"] .num-input`);
      await rec.step('number field increment', `window.__bench.arm('pointerdown', () => document.querySelector('[data-row="${k}"] .num-input').value !== ${JSON.stringify(before)})`, () => page.click(`[data-row="${k}"] .num-btn:last-child`));
    }
    await unmount(rec, `() => document.querySelectorAll('[data-row]').length === 0`);
  },

  async combobox(rec) {
    const { page, cdp } = rec.ctx;
    const n = PARAMS.combobox.n;
    await mount(rec, 'combobox', `() => !!document.querySelector('.input')`);
    const openCond = `() => window.__bench.visible('.cb-popup .item') === ${n}`;
    await rec.step('open (1000 items)', `window.__bench.arm('pointerdown', ${openCond})`, () => page.click('.cb-group .icon-btn'));
    rec.memory('memory:open', await heap(cdp, page));
    await page.focus('.input');
    let q = '';
    for (const ch of 'rom') {
      q += ch;
      await rec.step(
        'type to filter',
        `window.__bench.arm('keydown', () => { const els = [...document.querySelectorAll('.cb-popup .item')].filter((el) => el.checkVisibility()); return els.length > 0 && els.length < ${n} && [...els].every((el) => el.textContent.toLowerCase().includes(${JSON.stringify(q)})); })`,
        () => page.keyboard.press(ch),
      );
    }
    await page.keyboard.press('ControlOrMeta+A');
    await rec.step('clear filter (restore 1000)', `window.__bench.arm('keydown', ${openCond})`, () => page.keyboard.press('Backspace'));
    for (let i = 0; i < 10; i += 1) {
      const prev = await page.evaluate(() => document.querySelector('.cb-popup .item[data-highlighted]')?.textContent ?? null);
      await rec.step(
        'arrow down',
        `window.__bench.arm('keydown', () => { const el = document.querySelector('.cb-popup .item[data-highlighted]'); return !!el && el.textContent !== ${JSON.stringify(prev)}; })`,
        () => page.keyboard.press('ArrowDown'),
      );
    }
    await rec.step('select with Enter (close)', `window.__bench.arm('keydown', () => window.__bench.visible('.cb-popup') === 0 && document.getElementById('cb-status').textContent !== 'Selected: none')`, () => page.keyboard.press('Enter'));
    await rec.step('open (1000 items)', `window.__bench.arm('pointerdown', ${openCond})`, () => page.click('.cb-group .icon-btn'));
    await rec.step('close with Escape', `window.__bench.arm('keydown', () => window.__bench.visible('.cb-popup') === 0)`, () => page.keyboard.press('Escape'));
    await unmount(rec, `() => !document.querySelector('.input')`);
  },

  async form(rec) {
    const { page, cdp } = rec.ctx;
    const n = PARAMS.form.n;
    await mount(rec, 'form', `() => document.querySelectorAll('[data-section]').length === ${n}`);
    rec.memory('memory:mounted', await heap(cdp, page));

    await page.focus('[data-section="1"] .input');
    let typed = '';
    for (const ch of 'hello world') {
      typed += ch;
      await rec.step('keystroke in field', `window.__bench.arm('keydown', () => document.getElementById('last-name').textContent === ${JSON.stringify(typed)})`, () =>
        page.keyboard.press(ch === ' ' ? 'Space' : ch),
      );
    }
    await page.focus('[data-section="0"] .slider-thumb input');
    let level = Number(await page.getAttribute('[data-section="0"] .slider-thumb input', 'aria-valuenow'));
    for (let i = 0; i < 5; i += 1) {
      level += 1;
      await rec.step('slider ArrowRight', `window.__bench.arm('keydown', () => document.getElementById('last-level').textContent === '${level}')`, () => page.keyboard.press('ArrowRight'));
    }
    for (const plan of ['free', 'pro', 'team']) {
      await rec.step('radio change', `window.__bench.arm('pointerdown', () => document.getElementById('last-plan').textContent === '${plan}' && document.querySelector('[data-section="2"] [data-plan="${plan}"]').hasAttribute('data-checked'))`, () =>
        page.click(`[data-section="2"] [data-plan="${plan}"]`),
      );
    }
    for (const tab of ['billing', 'advanced', 'general']) {
      await rec.step('switch tab (remount panel)', `window.__bench.arm('pointerdown', () => document.querySelectorAll('[data-panel="${tab}"] [data-section]').length === ${n})`, () =>
        page.click(`.tab:text-is("${tab}")`),
      );
    }
    await rec.step(
      'submit (validate, show errors)',
      `(() => { const expected = [...document.querySelectorAll('[data-section] .input')].filter((el) => el.value === '').length; window.__bench.arm('pointerdown', () => document.querySelectorAll('.error').length === expected && expected > 0); })()`,
      () => page.click('.submit'),
    );
    await unmount(rec, `() => document.querySelectorAll('[data-section]').length === 0`);
  },

  async overlays(rec) {
    const { page } = rec.ctx;
    await mount(rec, 'overlays', `() => !!document.getElementById('open-dialog')`);
    for (let i = 0; i < 3; i += 1) {
      await rec.step('open dialog (40 switches)', `window.__bench.arm('pointerdown', () => window.__bench.visible('[role=dialog] .switch') === 40)`, () => page.click('#open-dialog'));
      await rec.step('close dialog', `window.__bench.arm('keydown', () => window.__bench.visible('[role=dialog]') === 0)`, () => page.keyboard.press('Escape'));
    }
    for (let i = 0; i < 3; i += 1) {
      await rec.step('open menu', `window.__bench.arm('pointerdown', () => window.__bench.visible('[role=menu]') === 1)`, () => page.click('#open-menu'));
      await page.keyboard.press('ArrowDown');
      await page.evaluate(() => window.__bench.settle());
      await rec.step('open submenu (ArrowRight)', `window.__bench.arm('keydown', () => window.__bench.visible('[role=menu]') === 2)`, () => page.keyboard.press('ArrowRight'));
      await rec.step('close menu tree', `window.__bench.arm('keydown', () => window.__bench.visible('[role=menu]') === 0)`, async () => {
        await page.keyboard.press('Escape');
        // Escape closes one level per press in some versions: press again only if needed.
        if (await page.evaluate(() => window.__bench.visible('[role=menu]') > 0)) await page.keyboard.press('Escape');
      });
    }
    for (let i = 0; i < 3; i += 1) {
      await rec.step('open popover', `window.__bench.arm('pointerdown', () => window.__bench.visible('.popup .btn') === 1)`, () => page.click('#open-popover'));
      await rec.step('close popover', `window.__bench.arm('keydown', () => window.__bench.visible('.popup') === 0)`, () => page.keyboard.press('Escape'));
    }
    for (const k of [0, 3, 6]) {
      const sel = `[data-acc-panel="item-${k}"]`;
      await rec.step('accordion expand', `window.__bench.arm('pointerdown', () => { const el = document.querySelector('${sel}'); return !!el && !el.hidden; })`, () => page.click(`[data-acc="item-${k}"]`));
      await rec.step('accordion collapse', `window.__bench.arm('pointerdown', () => { const el = document.querySelector('${sel}'); return !el || el.hidden; })`, () => page.click(`[data-acc="item-${k}"]`));
    }
    await unmount(rec, `() => !document.getElementById('open-dialog')`);
  },
};

// --- main loop -------------------------------------------------------------------------------
const browser = await chromium.launch({ headless: args.headed ? false : true, args: ['--no-sandbox'] });
const all = [];
const chromiumVersion = browser.version();
const boots = [];

async function session(framework, scenario, throttle, sessionIndex) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  await page.goto(`${base}/${framework}/index.html`);
  await page.waitForFunction(() => !!window.__bench);
  const boot = await metrics(cdp);
  const ready = await page.evaluate(() => window.__benchReady);
  heapOffsetMB = 0;
  const bootHeap = await heap(cdp, page);
  boots.push({ framework, throttle, ready, script: boot.ScriptDuration * 1000, task: boot.TaskDuration * 1000, ...bootHeap });
  if (BALLAST_MB > 0) {
    // Small records with strings and arrays, like app state, rather than one large buffer.
    await page.evaluate((mb) => {
      const records = [];
      const target = mb * 1048576;
      for (let bytes = 0; bytes < target; bytes += 120) {
        const i = records.length;
        records.push({ id: i, label: `record ${i}`, tags: [i % 7, i % 11], next: null });
      }
      window.__ballast = records;
    }, BALLAST_MB);
    heapOffsetMB = (await heap(cdp, page)).heapMB - bootHeap.heapMB;
  }

  const ctx = { page, cdp, iteration: 0, labels: { framework, scenario, throttle, session: sessionIndex } };
  const rec = new Recorder(ctx);
  for (let i = 0; i < ITERATIONS; i += 1) {
    ctx.iteration = i;
    await flows[scenario](rec);
    if (i === 0) rec.memory('memory:after unmount (1st)', await heap(cdp, page));
  }
  rec.memory('memory:after unmount (last)', await heap(cdp, page));
  if (errors.length) console.warn(`  ${framework}/${scenario}: ${errors.length} page errors, first: ${errors[0]}`);
  await context.close();
  return rec.samples;
}

for (const throttle of THROTTLES) {
  for (const scenario of SCENARIOS) {
    for (let s = 0; s < SESSIONS; s += 1) {
      // Alternate which framework goes first, so drift (thermal, background load) hits both.
      const order = s % 2 === 0 ? ['react', 'solid'] : ['solid', 'react'];
      for (const fw of order) {
        const t = Date.now();
        process.stdout.write(`${scenario} · ${fw} · ${throttle}x CPU · session ${s + 1}/${SESSIONS} … `);
        try {
          all.push(...(await session(fw, scenario, throttle, s)));
          console.log(`${((Date.now() - t) / 1000).toFixed(1)}s`);
        } catch (e) {
          console.log(`FAILED: ${e.message.split('\n').slice(0, 12).join('\n')}`);
          all.push({ framework: fw, scenario, throttle, session: s, error: e.message.split('\n')[0] });
        }
      }
    }
  }
}

await browser.close();
server.close();
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const meta = {
  date: new Date().toISOString(),
  chromium: chromiumVersion,
  params: PARAMS,
  iterations: ITERATIONS,
  sessions: SESSIONS,
  throttles: THROTTLES,
  ballastMB: BALLAST_MB,
};
fs.writeFileSync(OUT, JSON.stringify({ meta, boots, samples: all }, null, 1));
console.log(`\nWrote ${path.relative(process.cwd(), OUT)} (${all.length} samples)`);
