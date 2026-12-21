// Port of test/setupVitest.ts
//
// Solid: `@mui/internal-test-utils/setupVitest` (React testing-library setup and console checks) is
// replaced by `@solidjs/testing-library`'s `cleanup`. Upstream's second reset of the source module
// copies (compiler tests with workspace aliases disabled) has no counterpart here.
import './addVitestMatchers';
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@solidjs/testing-library';
import { afterEach, vi } from 'vitest';
import { configure } from '@testing-library/dom';
import { flush } from 'solid-js';
import { cleanupServerRendered } from './utils';
import { reset as resetBuiltError } from '../src/base-utils/error';
import { resetAnimationFrameScheduler as resetBuiltScheduler } from '../src/base-utils/useAnimationFrame';

afterEach(cleanup);
afterEach(cleanupServerRendered);

// Upstream's `screen.findBy*` / `waitFor` come from React Testing Library, whose async wrapper
// drains a macrotask after the callback settles (`setTimeout(0)`, advanced when fake timers are
// on). Work scheduled from a just-settled state (Floating UI's first `computePosition`, effects
// queued behind it) has landed by the time they resolve; the same drain is applied here.
configure({
  asyncWrapper: async (cb) => {
    const result = await cb();
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
      if (vi.isFakeTimers()) {
        vi.advanceTimersByTime(0);
      }
    });
    flush();
    return result;
  },
});

afterEach(() => {
  globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  // `warn` and `error` share one log-once store, so this also clears deduplicated warnings.
  resetBuiltError();
  // Drop animation frame callbacks that were scheduled but never ran (e.g. under fake timers torn
  // down before the frame fired). The scheduler is process-global, so without this they would leak
  // into a later test and run there against stale state.
  resetBuiltScheduler();
});

globalThis.BASE_UI_ANIMATIONS_DISABLED = true;

// Solid: upstream's replacement always returns 0, so `cancelAnimationFrame` cancels nothing. Its
// `render` is async, which lets mount-time frames (e.g. `FloatingFocusManager`'s initial focus) run
// before a test acts; ours is synchronous, so a stale frame must be cancellable as in a browser.
if (typeof window !== 'undefined' && window?.navigator?.userAgent?.includes('jsdom')) {
  globalThis.requestAnimationFrame = (cb) =>
    setTimeout(() => cb(0), 0) as unknown as number;
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
}

// Port of `@mui/internal-test-utils/setupVitest`'s jsdom `Touch` polyfill.
if (typeof window !== 'undefined' && window.navigator.userAgent.includes('jsdom')) {
  // Not yet supported: https://github.com/jsdom/jsdom/issues/2152
  (globalThis as any).window.Touch ??= class Touch {
    declare instance: any;

    constructor(instance: any) {
      this.instance = instance;
    }

    get identifier() {
      return this.instance.identifier;
    }

    get pageX() {
      return this.instance.pageX;
    }

    get pageY() {
      return this.instance.pageY;
    }

    get clientX() {
      return this.instance.clientX;
    }

    get clientY() {
      return this.instance.clientY;
    }
  };
}
