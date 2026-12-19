// Port of packages/react/src/toast/provider/ToastProvider.test.tsx
//
// Solid: rewritten against `test-utils`; `setProps` becomes signals and the test components'
// layout effects become `createEffect`s.
// Dropped (React-only):
// - 'does not sync provider props from an abandoned render' (Suspense + `useTransition`);
// - the 'React.Activity' block (3 cases): Solid has no `<Activity>` that tears down effects
//   while keeping state.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEffect, createSignal } from 'solid-js';
import { flush, render, resetBrowserPointer } from 'test-utils';
import { Toast } from '..';
import { useToastProviderContext } from './ToastProviderContext';
import { clock, flushMicrotasks } from '../utils/test-utils';

describe('<Toast.Provider />', () => {
  clock.withFakeTimers();

  // Keep tests isolated: a real pointer left over a toast by an earlier test hovers it and
  // pauses its timer.
  beforeEach(resetBrowserPointer);

  it('syncs a changed timeout before descendant layout effects', async () => {
    const onClose = vi.fn();

    function AddToastInLayoutEffect(props: { active: boolean }) {
      const { add } = Toast.useToastManager();

      createEffect(
        () => props.active,
        (active) => {
          if (active) {
            add({ id: 'toast', title: 'Toast', onClose });
          }
        },
      );

      return null;
    }

    const [timeout, setTimeoutProp] = createSignal(5000);
    const [addToast, setAddToast] = createSignal(false);

    render(() => (
      <Toast.Provider timeout={timeout()}>
        <AddToastInLayoutEffect active={addToast()} />
      </Toast.Provider>
    ));

    setTimeoutProp(1000);
    setAddToast(true);
    flush();

    clock.tick(999);
    await flushMicrotasks();
    expect(onClose).not.toHaveBeenCalled();

    clock.tick(2);
    await flushMicrotasks();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('syncs a changed limit before descendant layout effects', () => {
    const observeToasts = vi.fn();

    function AddToastsInLayoutEffect(props: { active: boolean }) {
      const { add } = Toast.useToastManager();

      createEffect(
        () => props.active,
        (active) => {
          if (active) {
            add({ id: 'first', title: 'First', timeout: 0 });
            add({ id: 'second', title: 'Second', timeout: 0 });
          }
        },
      );

      return null;
    }

    function ObserveToastsInLayoutEffect(props: { active: boolean }) {
      const store = useToastProviderContext();

      createEffect(
        () => props.active,
        (active) => {
          if (active) {
            observeToasts(
              store.state.toasts.map((toast) => ({
                id: toast.id,
                limited: toast.limited,
              })),
            );
          }
        },
      );

      return null;
    }

    const [limit, setLimit] = createSignal(3);
    const [runEffects, setRunEffects] = createSignal(false);

    render(() => (
      <Toast.Provider limit={limit()}>
        <AddToastsInLayoutEffect active={runEffects()} />
        <ObserveToastsInLayoutEffect active={runEffects()} />
      </Toast.Provider>
    ));

    setLimit(1);
    setRunEffects(true);
    flush();

    expect(observeToasts).toHaveBeenCalledWith([
      { id: 'second', limited: false },
      { id: 'first', limited: true },
    ]);
  });
});
