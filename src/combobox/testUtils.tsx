// Solid-only: helpers shared by the Combobox tests. Upstream uses `createRenderer` from
// `#test-utils` (React `act`, `user` from `@testing-library/user-event`).
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { flush } from '../../test/utils';

type User = ReturnType<typeof userEvent.setup>;

/**
 * `userEvent.setup()` whose actions flush Solid's pending updates (and the microtasks queued by
 * them) once they resolve, like `act()` does upstream.
 */
export function setupUser(): User {
  const user = userEvent.setup(
    vi.isFakeTimers() ? { advanceTimers: (ms) => vi.advanceTimersByTime(ms) } : {},
  );
  return new Proxy(user, {
    get(target, key) {
      const value = (target as any)[key];
      if (typeof value !== 'function') {
        return value;
      }
      return async (...args: unknown[]) => {
        const result = await value.apply(target, args);
        await flushMicrotasks();
        return result;
      };
    },
  });
}

/**
 * Upstream `flushMicrotasks()`: lets queued microtasks run and flushes Solid after each.
 */
export async function flushMicrotasks() {
  for (let i = 0; i < 3; i += 1) {
    flush();
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
  flush();
}

/**
 * Upstream `act(() => element.focus())`.
 */
export async function focus(element: HTMLElement) {
  element.focus();
  await flushMicrotasks();
}

/**
 * Upstream `act(fn)`: runs `fn`, then flushes Solid and the microtasks it queued.
 */
export async function act(fn: () => unknown) {
  await fn();
  await flushMicrotasks();
}
