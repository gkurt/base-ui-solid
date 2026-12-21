/**
 * Test helpers for Solid 2.0. Signal writes only become visible after a flush, and
 * @solidjs/testing-library 1.x no longer re-exports fireEvent, so we wrap
 * @testing-library/dom's fireEvent to flush after every dispatched event.
 */
import { fireEvent as domFireEvent, waitFor, screen, within } from '@testing-library/dom';
import { render as solidRender, cleanup } from '@solidjs/testing-library';
import { createComponent, createStore, flush as solidFlush } from 'solid-js';
import { hydrate as solidHydrate, type JSX } from '@solidjs/web';
import { isJSDOM } from '../src/base-utils/testUtils';

export { waitFor, screen, within, cleanup };

/**
 * Flush until settled. Writes scheduled with `onFlush` (e.g. composite registration from refs)
 * land after a flush and queue another one; in the browser that happens before paint.
 */
export function flush() {
  for (let i = 0; i < 5; i++) solidFlush();
}

export function render(...args: Parameters<typeof solidRender>) {
  const result = solidRender(...args);
  flush();
  return result;
}

type ServerRenderResult = { html: string; hydrationScript: string; warnings: string[] };
type ServerRenderedComponent<Props> = (props: Props) => JSX.Element;

const serverRendered: Array<{ container: HTMLElement; dispose?: () => void }> = [];

/**
 * Port of `createRenderer().renderToString` (`@mui/internal-test-utils`): renders `Component` with
 * Solid's server build, puts the markup in a container in the document and returns `hydrate()`,
 * which hydrates it on the client. Solid compiles JSX differently for the server, so `Component`
 * must be exported from a `*.fixtures.tsx` module (see test/ssr/ssrFixturesPlugin.ts), and its
 * props must be serializable. `warnings` lists what the server render logged. `hydrate()` returns
 * `setProps`, which changes the hydrated component's props.
 */
export async function renderToString<Props extends Record<string, unknown>>(
  Component: ServerRenderedComponent<Props>,
  props: Props = {} as Props,
) {
  const source: { moduleId: string; exportName: string } | undefined = (
    globalThis as any
  ).__ssrFixtureSources?.get(Component);
  if (!source) {
    throw new Error('renderToString: the component must be exported from a *.fixtures.tsx module.');
  }
  const result = await renderOnServer(source.moduleId, source.exportName, props);
  // Solid's hydration bootstrap (`_$HY`), which a server-rendered page runs before hydrating. A
  // page hydrates once: Solid marks `_$HY` done and renders later `hydrate()` calls on the client,
  // so each server render starts from a fresh one.
  delete (globalThis as any)._$HY;
  // eslint-disable-next-line no-new-func
  new Function(result.hydrationScript)();
  const container = document.createElement('div');
  container.innerHTML = result.html;
  document.body.appendChild(container);
  const entry: (typeof serverRendered)[number] = { container };
  serverRendered.push(entry);
  return {
    container,
    html: result.html,
    warnings: result.warnings,
    hydrate() {
      const [liveProps, setLiveProps] = createStore<Record<string, unknown>>({ ...props });
      entry.dispose = solidHydrate(() => createComponent(Component, liveProps as Props), container);
      flush();
      return {
        setProps(nextProps: Partial<Props>) {
          setLiveProps((draft: Record<string, unknown>) => {
            Object.assign(draft, nextProps);
          });
          flush();
        },
      };
    },
  };
}

async function renderOnServer(
  moduleId: string,
  exportName: string,
  props: Record<string, unknown>,
): Promise<ServerRenderResult> {
  if (!isJSDOM) {
    const { commands } = await import('vitest/browser');
    return (commands as any).renderOnServer(moduleId, exportName, props);
  }
  // jsdom tests run in Node: render directly. The path is a variable so a browser build doesn't
  // try to bundle the Node-only module.
  const nodeModule = './ssr/renderOnServer';
  const { renderOnServer: render } = await import(/* @vite-ignore */ nodeModule);
  return render(moduleId, exportName, props);
}

/** Disposes and removes what `renderToString` mounted (test/setup.ts runs it after each test). */
export function cleanupServerRendered() {
  for (const entry of serverRendered.splice(0)) {
    entry.dispose?.();
    entry.container.remove();
  }
}

type FireEvent = typeof domFireEvent;
const wrap = <F extends (...a: any[]) => boolean>(fn: F) =>
  ((...a: any[]) => {
    const r = fn(...a);
    flush();
    return r;
  }) as F;

export const fireEvent: FireEvent = Object.assign(
  wrap(domFireEvent as any),
  Object.fromEntries(Object.entries(domFireEvent).map(([k, v]) => [k, wrap(v as any)])),
) as FireEvent;

// Port of packages/react/test/index.ts (helper re-exports). `createRenderer`/`advanceReactClock`
// have no counterpart: tests call `render` from here and drive time with `vi.useFakeTimers()`.
export * from '../src/base-utils/testUtils';
export { pasteText } from './clipboard';
export { createFormDataSpy } from './formData';
export { mergeRefs } from './mergeRefs';
export { mockRuntimeLocale } from './mockRuntimeLocale';
export { resetBrowserPointer } from './resetBrowserPointer';
export { isScrollLocked } from './scrollLock';
export * from './wait';
export { waitForPositioned } from './waitForPositioned';
