// Framework-agnostic measuring helpers. Both apps install this on `window.__bench`; the Playwright
// runner (scripts/run.mjs) arms a measurement, performs real input, then awaits the result.
//
// A measurement starts when the triggering event reaches `window` in the capture phase (before any
// framework handler), and ends after the first frame in which `done()` holds has been painted
// (rAF, then a message posted from it, which runs after the frame is presented). This is the same
// "input to next paint" interval that INP reports, without INP's 8ms rounding.

export interface BenchApp {
  framework: 'react' | 'solid';
  mount(scenario: string, params: Record<string, number>): void;
  unmount(): void;
  op(name: string): void;
}

const ops = new Map<string, () => void>();
/** Scenario components register data operations (e.g. "update every 10th row") here. */
export function registerOp(name: string, fn: () => void) {
  ops.set(name, fn);
  return () => {
    if (ops.get(name) === fn) ops.delete(name);
  };
}
export function runOp(name: string) {
  const fn = ops.get(name);
  if (!fn) throw new Error(`No op "${name}" registered`);
  fn();
}

function afterFramePainted(cb: () => void) {
  const channel = new MessageChannel();
  channel.port1.onmessage = () => cb();
  channel.port2.postMessage(0);
}

function waitUntil(done: () => boolean, t0: number, timeout: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const check = () => {
      let ok = false;
      try {
        ok = done();
      } catch {
        ok = false;
      }
      if (ok) {
        // We are inside rAF, i.e. before this frame's paint: resolve once it has been presented.
        afterFramePainted(() => resolve(performance.now() - t0));
      } else if (performance.now() - t0 > timeout) {
        reject(new Error(`Condition not met within ${timeout}ms: ${done.toString()}`));
      } else {
        requestAnimationFrame(check);
      }
    };
    requestAnimationFrame(check);
  });
}

let pending: Promise<number> | null = null;

const bench = {
  app: null as BenchApp | null,
  /** Arm a measurement started by the next `type` event dispatched anywhere in the page. */
  arm(type: string, done: () => boolean = () => true, timeout = 10000) {
    pending = new Promise<number>((resolve, reject) => {
      const onEvent = () => {
        window.removeEventListener(type, onEvent, true);
        waitUntil(done, performance.now(), timeout).then(resolve, reject);
      };
      window.addEventListener(type, onEvent, true);
    });
  },
  /** Measure a programmatic operation (mount, data update...) from call to painted `done()`. */
  run(fn: () => void, done: () => boolean = () => true, timeout = 20000) {
    const t0 = performance.now();
    fn();
    pending = waitUntil(done, t0, timeout);
  },
  result(): Promise<number> {
    const p = pending;
    pending = null;
    if (!p) return Promise.reject(new Error('Nothing armed'));
    return p;
  },
  /** Resolve after two painted frames and an idle macrotask: trailing effects have run. */
  settle(): Promise<void> {
    return new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => afterFramePainted(() => setTimeout(resolve, 30)))),
    );
  },
  runOp,
  /** Number of elements matching `selector` that are rendered and visible. */
  visible(selector: string) {
    let count = 0;
    document.querySelectorAll(selector).forEach((el) => {
      if (el.checkVisibility({ visibilityProperty: true })) count += 1;
    });
    return count;
  },
};

declare global {
  interface Window {
    __bench: typeof bench;
  }
}

export function installHarness(app: BenchApp) {
  bench.app = app;
  window.__bench = bench;
  (window as any).__benchReady = performance.now();
}
