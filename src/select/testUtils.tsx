// Solid-only: helpers shared by the Select tests. Upstream uses `createRenderer` from
// `#test-utils` (React `act`, `user` from `@testing-library/user-event`).
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import type { JSX } from '@solidjs/web';
import { flush } from '../../test/utils';
import { Select } from '.';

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
 * The tree most upstream tests render: a trigger with the value, and a popup with one item per
 * value.
 */
export function BasicSelect(props: {
  rootProps?: Record<string, any>;
  items?: string[];
  list?: boolean;
  children?: JSX.Element;
}) {
  const items = () => props.items ?? ['a', 'b'];
  const renderItems = () =>
    items().map((item) => (
      <Select.Item value={item}>
        <Select.ItemText>{item}</Select.ItemText>
      </Select.Item>
    ));
  return (
    <Select.Root {...(props.rootProps ?? {})}>
      <Select.Trigger data-testid="trigger">
        <Select.Value data-testid="value" />
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner data-testid="positioner">
          <Select.Popup data-testid="popup">
            {props.list ? <Select.List>{renderItems()}</Select.List> : renderItems()}
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
      {props.children}
    </Select.Root>
  );
}
