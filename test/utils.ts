/**
 * Test helpers for Solid 2.0. Signal writes only become visible after a flush, and
 * @solidjs/testing-library 1.x no longer re-exports fireEvent, so we wrap
 * @testing-library/dom's fireEvent to flush after every dispatched event.
 */
import { fireEvent as domFireEvent, waitFor, screen, within } from '@testing-library/dom';
import { render as solidRender, cleanup } from '@solidjs/testing-library';
import { flush as solidFlush } from 'solid-js';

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
