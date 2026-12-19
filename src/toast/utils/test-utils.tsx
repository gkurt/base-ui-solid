// Port of packages/react/src/toast/utils/test-utils.tsx
// Solid: the list is a keyed `<For>` (upstream: `key={toastItem.id}`). Also exports the fake-clock
// helpers the toast tests share (see below).
import { For } from 'solid-js';
import { afterEach, beforeEach, vi } from 'vitest';
import { flush } from 'test-utils';
import { Toast } from '..';

/**
 * @internal
 */
export function Button() {
  const { add } = Toast.useToastManager();
  return (
    <button
      type="button"
      onClick={() => {
        add({
          title: 'title',
          description: 'description',
          actionProps: {
            id: 'action',
            children: 'action',
          },
        });
      }}
    >
      add
    </button>
  );
}

/**
 * @internal
 */
export function List() {
  const { toasts } = Toast.useToastManager();
  return (
    <For each={toasts()} keyed={(toastItem) => toastItem.id}>
      {(toastItem) => (
        <Toast.Root toast={toastItem()} data-testid="root">
          <Toast.Title data-testid="title" />
          <Toast.Description data-testid="description" />
          <Toast.Close aria-label="close-press" />
          <Toast.Action data-testid="action" />
        </Toast.Root>
      )}
    </For>
  );
}

// Solid-only: counterparts of `createRenderer()`'s `clock` and `flushMicrotasks` from
// `@mui/internal-test-utils`, which the toast tests share. Each step flushes Solid's queue.
export async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
  flush();
}

export const clock = {
  tick(ms: number) {
    vi.advanceTimersByTime(ms);
    flush();
  },
  async tickAsync(ms: number) {
    await vi.advanceTimersByTimeAsync(ms);
    flush();
  },
  async runAll() {
    await vi.runOnlyPendingTimersAsync();
    flush();
  },
  withFakeTimers() {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(async () => {
      await vi.runOnlyPendingTimersAsync();
      vi.useRealTimers();
    });
  },
};
