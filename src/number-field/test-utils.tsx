// Solid-only test helper: no upstream counterpart. Stand-ins for the parts of upstream's
// `createRenderer` (`#test-utils`) and `@mui/internal-test-utils` that the number field tests use:
// - `render` returns user-event's `user`, wrapped so every action flushes Solid writes.
// - `act` runs the callback, then flushes (Solid has no `act`; writes land after a flush).
// - `createClock` fakes timers and flushes Solid between every millisecond, as a browser runs
//   microtasks between timer tasks.
import { afterEach, beforeEach, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createStore } from 'solid-js';
import type { Component } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { render as baseRender, flush } from 'test-utils';

type UserEvent = ReturnType<typeof userEvent.setup>;

// Solid 2 spreads rewrite an input's `value` whenever any other spread prop changes (controlled
// inputs). Browsers keep the selection when the value written is unchanged (HTML: the cursor moves
// to the end only "if the new value is different"), but jsdom always moves it, and so does
// user-event's value interceptor. Skip same-value writes so caret assertions see browser behavior.
function guardSameValueWrites(target: object) {
  const descriptor =
    Object.getOwnPropertyDescriptor(target, 'value') ??
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!;
  Object.defineProperty(target, 'value', {
    ...descriptor,
    configurable: true,
    set(this: HTMLInputElement, next: string) {
      if (descriptor.get!.call(this) === String(next ?? '')) {
        return;
      }
      descriptor.set!.call(this, next);
    },
  });
}
guardSameValueWrites(HTMLInputElement.prototype);

// user-event installs its interceptor on an element when it gains focus (`focus`, capture phase);
// `focusin` follows, so the guard wraps the interceptor.
const guardedElements = new WeakSet<Element>();
document.addEventListener('focusin', (event) => {
  const target = event.target;
  if (target instanceof HTMLInputElement && !guardedElements.has(target)) {
    if (Object.getOwnPropertyDescriptor(target, 'value')) {
      guardedElements.add(target);
      guardSameValueWrites(target);
    }
  }
});

async function settle() {
  await Promise.resolve();
  await Promise.resolve();
  flush();
}

function wrapUser(user: UserEvent): UserEvent {
  return new Proxy(user, {
    get(target, key) {
      const value = (target as any)[key];
      if (typeof value !== 'function') {
        return value;
      }
      return async (...args: any[]) => {
        const result = await value.apply(target, args);
        await settle();
        return result;
      };
    },
  });
}

export function render(ui: () => JSX.Element, options?: { advanceTimers?: (ms: number) => void }) {
  const result = baseRender(ui);
  // Created on first use: user-event intercepts the value setters of the elements it prepares and
  // moves the caret on every programmatic write, which Solid's same-value rewrites would trigger.
  let user: UserEvent | undefined;
  return {
    ...result,
    get user() {
      user ??= wrapUser(
        userEvent.setup(
          options?.advanceTimers ? { advanceTimers: options.advanceTimers } : undefined,
        ),
      );
      return user;
    },
  };
}

/**
 * Stand-in for upstream's `setProps`: renders `Component` with props held in a store, so
 * `setProps` updates them in place.
 */
export function renderWithProps<P extends object>(Component: Component<P>, initialProps: NoInfer<P>) {
  const [props, setStoreProps] = createStore<Record<string, unknown>>({ ...(initialProps as Record<string, unknown>) });
  const result = render(() => <Component {...(props as P)} />);
  return Object.assign(result, {
    setProps(next: Partial<P>) {
      setStoreProps((draft: any) => {
        Object.assign(draft, next);
      });
      flush();
    },
  });
}

export function act(callback: () => void): void;
export function act(callback: () => Promise<void>): Promise<void>;
export function act(callback: () => void | Promise<void>): void | Promise<void> {
  const result = callback();
  if (result && typeof (result as Promise<void>).then === 'function') {
    return (result as Promise<void>).then(settle);
  }
  flush();
  return undefined;
}

export function createClock() {
  const clock = {
    withFakeTimers() {
      beforeEach(() => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
      });
      afterEach(() => {
        vi.useRealTimers();
      });
    },
    tick(ms: number) {
      flush();
      for (let i = 0; i < ms; i += 1) {
        vi.advanceTimersByTime(1);
        flush();
      }
    },
  };
  return clock;
}

/**
 * Port of `pasteText` from `#test-utils`: dispatches a `paste` event carrying `text`.
 */
export function pasteText(element: Element, text: string) {
  const event = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
  Object.defineProperty(event, 'clipboardData', {
    value: { getData: (type: string) => (type === 'text/plain' ? text : '') },
  });
  element.dispatchEvent(event);
  flush();
  return event;
}
